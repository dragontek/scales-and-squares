package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/big"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/notnil/chess"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

const (
	codeAlphabet               = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	minMovesForRatedResign     = 6
	maxRatedGamesPerPairPerDay = 3
	quickMatchRematchCooldown  = 5 * time.Minute
)

var allowedAiCategories = map[string]bool{
	"beginner": true, "casual": true, "intermediate": true, "advanced": true, "master": true,
	"reversi_easy": true, "reversi_medium": true, "reversi_hard": true,
	"connect4_easy": true, "connect4_medium": true, "connect4_hard": true,
	"checkers_easy": true, "checkers_medium": true, "checkers_hard": true,
}

type spectatorEntry struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func nowISO() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func normalizeGameType(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "reversi", "connect4", "checkers":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "chess"
	}
}

func pvpCategoryFor(gameType string) string {
	switch gameType {
	case "reversi":
		return "reversi_pvp"
	case "connect4":
		return "connect4_pvp"
	case "checkers":
		return "checkers_pvp"
	default:
		return "pvp"
	}
}

func sanitizeName(raw, fallback string) string {
	cleaned := strings.Join(strings.Fields(strings.TrimSpace(raw)), " ")
	if len(cleaned) > 32 {
		cleaned = cleaned[:32]
	}
	if cleaned == "" {
		return fallback
	}
	return cleaned
}

func generateRoomCode(length int) string {
	var b strings.Builder
	maxIdx := big.NewInt(int64(len(codeAlphabet)))
	for i := 0; i < length; i++ {
		n, err := rand.Int(rand.Reader, maxIdx)
		if err != nil {
			b.WriteByte(codeAlphabet[i%len(codeAlphabet)])
			continue
		}
		b.WriteByte(codeAlphabet[n.Int64()])
	}
	return b.String()
}

func computeElo(ratingA, ratingB int, scoreA float64) (int, int) {
	expectedA := 1.0 / (1.0 + math.Pow(10.0, float64(ratingB-ratingA)/400.0))
	expectedB := 1.0 - expectedA
	scoreB := 1.0 - scoreA
	nextA := int(math.Max(100, math.Round(float64(ratingA)+32.0*(scoreA-expectedA))))
	nextB := int(math.Max(100, math.Round(float64(ratingB)+32.0*(scoreB-expectedB))))
	return nextA, nextB
}

func userRating(rec *core.Record) int {
	r := rec.GetInt("rating")
	if r < 100 {
		return 1200
	}
	return r
}

func userDisplayName(rec *core.Record, requested string) string {
	fallback := rec.GetString("name")
	if fallback == "" {
		email := rec.GetString("email")
		if idx := strings.Index(email, "@"); idx > 0 {
			fallback = email[:idx]
		} else {
			fallback = "Player"
		}
	}
	return sanitizeName(requested, fallback)
}

func upsertCategoryStat(app core.App, userID, displayName, category, outcome string, overrideRating *int) (*core.Record, error) {
	col, err := app.FindCollectionByNameOrId("leaderboard_stats")
	if err != nil {
		return nil, err
	}
	rec, err := app.FindFirstRecordByFilter(
		"leaderboard_stats",
		"userId = {:uid} && category = {:cat}",
		dbx.Params{"uid": userID, "cat": category},
	)
	if err != nil || rec == nil {
		rec = core.NewRecord(col)
		rec.Set("userId", userID)
		rec.Set("category", category)
		rec.Set("rating", 1200)
	}

	wins := rec.GetInt("wins")
	losses := rec.GetInt("losses")
	draws := rec.GetInt("draws")
	switch outcome {
	case "win":
		wins++
	case "loss":
		losses++
	case "draw":
		draws++
	}
	gamesPlayed := wins + losses + draws
	winRate := 0.0
	if gamesPlayed > 0 {
		winRate = math.Round(float64(wins)/float64(gamesPlayed)*10000) / 10000
	}
	rating := rec.GetInt("rating")
	if rating < 100 {
		rating = 1200
	}
	if overrideRating != nil {
		rating = *overrideRating
	}

	rec.Set("displayName", sanitizeName(displayName, rec.GetString("displayName")))
	rec.Set("wins", wins)
	rec.Set("losses", losses)
	rec.Set("draws", draws)
	rec.Set("gamesPlayed", gamesPlayed)
	rec.Set("winRate", winRate)
	rec.Set("rating", rating)

	if err := app.Save(rec); err != nil {
		return nil, err
	}
	return rec, nil
}

func countGameMoves(game *core.Record) int {
	var moves []any
	if err := json.Unmarshal([]byte(game.GetString("movesJson")), &moves); err == nil && len(moves) > 0 {
		return len(moves)
	}
	var state struct {
		MoveCount int `json:"moveCount"`
	}
	if err := json.Unmarshal([]byte(game.GetString("stateJson")), &state); err == nil && state.MoveCount > 0 {
		return state.MoveCount
	}
	return 0
}

func countRatedGamesBetweenToday(app core.App, userA, userB string) int {
	if userA == "" || userB == "" {
		return 0
	}
	since := time.Now().UTC().Add(-24 * time.Hour).Format(time.RFC3339)
	recs, err := app.FindRecordsByFilter(
		"games",
		"status = 'completed' && isRated = true && lastMoveAt > {:since} && ((whiteId = {:a} && blackId = {:b}) || (whiteId = {:b} && blackId = {:a}))",
		"",
		maxRatedGamesPerPairPerDay+2,
		0,
		dbx.Params{"since": since, "a": userA, "b": userB},
	)
	if err != nil {
		return 0
	}
	return len(recs)
}

func playedRecently(app core.App, userA, userB string, window time.Duration) bool {
	if userA == "" || userB == "" {
		return false
	}
	since := time.Now().UTC().Add(-window).Format(time.RFC3339)
	rec, err := app.FindFirstRecordByFilter(
		"games",
		"lastMoveAt > {:since} && ((whiteId = {:a} && blackId = {:b}) || (whiteId = {:b} && blackId = {:a}))",
		dbx.Params{"since": since, "a": userA, "b": userB},
	)
	return err == nil && rec != nil
}

func recordGameOutcome(app core.App, game *core.Record, winner string) {
	// Only rated Quick Match games count toward Elo and PvP leaderboards
	if !game.GetBool("isRated") {
		return
	}
	whiteID := game.GetString("whiteId")
	blackID := game.GetString("blackId")
	if whiteID == "" || blackID == "" || whiteID == blackID || (winner != "white" && winner != "black" && winner != "draw") {
		return
	}
	// Anti-boosting belt-and-suspenders: cap rated games per opponent pair per 24h
	// (current game is already saved as completed, so allow up to maxRatedGamesPerPairPerDay)
	if countRatedGamesBetweenToday(app, whiteID, blackID) > maxRatedGamesPerPairPerDay {
		return
	}

	whiteUser, errW := app.FindRecordById("users", whiteID)
	blackUser, errB := app.FindRecordById("users", blackID)
	if errW != nil || errB != nil {
		return
	}

	whiteScore := 0.0
	if winner == "white" {
		whiteScore = 1.0
	} else if winner == "draw" {
		whiteScore = 0.5
	}

	nextW := userRating(whiteUser)
	nextB := userRating(blackUser)
	if game.GetBool("isRated") {
		nextW, nextB = computeElo(nextW, nextB, whiteScore)
	}

	wOutcome := "draw"
	bOutcome := "draw"
	if winner == "white" {
		wOutcome = "win"
		bOutcome = "loss"
		whiteUser.Set("wins", whiteUser.GetInt("wins")+1)
		blackUser.Set("losses", blackUser.GetInt("losses")+1)
	} else if winner == "black" {
		wOutcome = "loss"
		bOutcome = "win"
		whiteUser.Set("losses", whiteUser.GetInt("losses")+1)
		blackUser.Set("wins", blackUser.GetInt("wins")+1)
	} else {
		whiteUser.Set("draws", whiteUser.GetInt("draws")+1)
		blackUser.Set("draws", blackUser.GetInt("draws")+1)
	}
	whiteUser.Set("gamesPlayed", whiteUser.GetInt("gamesPlayed")+1)
	whiteUser.Set("rating", nextW)
	blackUser.Set("gamesPlayed", blackUser.GetInt("gamesPlayed")+1)
	blackUser.Set("rating", nextB)

	_ = app.Save(whiteUser)
	_ = app.Save(blackUser)

	cat := pvpCategoryFor(normalizeGameType(game.GetString("gameType")))
	_, _ = upsertCategoryStat(app, whiteID, game.GetString("whiteName"), cat, wOutcome, &nextW)
	_, _ = upsertCategoryStat(app, blackID, game.GetString("blackName"), cat, bOutcome, &nextB)
}

func parseSpectators(raw string) []spectatorEntry {
	var list []spectatorEntry
	_ = json.Unmarshal([]byte(raw), &list)
	return list
}

func registerGameRoutes(se *core.ServeEvent) {
	app := se.App
	grp := se.Router.Group("/api/ss")
	grp.Bind(apis.RequireAuth())

	// POST /api/ss/create-room
	grp.POST("/create-room", func(e *core.RequestEvent) error {
		var body struct {
			DisplayName string `json:"displayName"`
			GameType    string `json:"gameType"`
			IsRated     bool   `json:"isRated"`
		}
		_ = e.BindBody(&body)

		col, err := app.FindCollectionByNameOrId("games")
		if err != nil {
			return e.InternalServerError("games collection missing", err)
		}

		gameType := normalizeGameType(body.GameType)
		fen, stateJSON := initialStateForGame(gameType)

		code := generateRoomCode(6)
		for i := 0; i < 4; i++ {
			if existing, _ := app.FindFirstRecordByFilter("games", "roomCode = {:c}", dbx.Params{"c": code}); existing == nil {
				break
			}
			code = generateRoomCode(6)
		}

		rec := core.NewRecord(col)
		rec.Set("roomCode", code)
		rec.Set("gameType", gameType)
		rec.Set("status", "waiting")
		rec.Set("whiteId", e.Auth.Id)
		rec.Set("blackId", "")
		rec.Set("whiteName", userDisplayName(e.Auth, body.DisplayName))
		rec.Set("blackName", "")
		rec.Set("fen", fen)
		rec.Set("movesJson", "[]")
		rec.Set("stateJson", stateJSON)
		rec.Set("spectatorsJson", "[]")
		rec.Set("turn", "w")
		rec.Set("winner", "none")
		rec.Set("endReason", "none")
		// Private room-code matches are always friendly/unrated to prevent leaderboard boosting
		rec.Set("isRated", false)
		rec.Set("lastMoveAt", nowISO())

		if err := app.Save(rec); err != nil {
			return e.InternalServerError("failed to create room", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"game": rec})
	})

	// POST /api/ss/join-room
	grp.POST("/join-room", func(e *core.RequestEvent) error {
		var body struct {
			RoomCode    string `json:"roomCode"`
			DisplayName string `json:"displayName"`
		}
		if err := e.BindBody(&body); err != nil {
			return e.BadRequestError("invalid payload", err)
		}
		code := strings.ToUpper(strings.TrimSpace(body.RoomCode))
		if code == "" {
			return e.BadRequestError("Room code is required.", nil)
		}

		game, err := app.FindFirstRecordByFilter("games", "roomCode = {:c}", dbx.Params{"c": code})
		if err != nil || game == nil {
			return e.NotFoundError(fmt.Sprintf(`Room "%s" not found.`, code), nil)
		}

		uid := e.Auth.Id
		if game.GetString("whiteId") == uid {
			return e.JSON(http.StatusOK, map[string]any{"game": game, "role": "white"})
		}
		if game.GetString("blackId") == uid {
			return e.JSON(http.StatusOK, map[string]any{"game": game, "role": "black"})
		}

		name := userDisplayName(e.Auth, body.DisplayName)
		spectators := parseSpectators(game.GetString("spectatorsJson"))
		filtered := make([]spectatorEntry, 0, len(spectators))
		for _, s := range spectators {
			if s.ID != uid {
				filtered = append(filtered, s)
			}
		}

		if game.GetString("status") == "waiting" && game.GetString("blackId") == "" {
			specBytes, _ := json.Marshal(filtered)
			game.Set("blackId", uid)
			game.Set("blackName", name)
			game.Set("spectatorsJson", string(specBytes))
			game.Set("status", "active")
			game.Set("lastMoveAt", nowISO())
			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to join room", err)
			}
			return e.JSON(http.StatusOK, map[string]any{"game": game, "role": "black"})
		}

		filtered = append(filtered, spectatorEntry{ID: uid, Name: name})
		if len(filtered) > 30 {
			filtered = filtered[len(filtered)-30:]
		}
		specBytes, _ := json.Marshal(filtered)
		game.Set("spectatorsJson", string(specBytes))
		if err := app.Save(game); err != nil {
			return e.InternalServerError("failed to spectate room", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"game": game, "role": "spectator"})
	})

	// POST /api/ss/challenge-winner
	grp.POST("/challenge-winner", func(e *core.RequestEvent) error {
		var body struct {
			GameID      string `json:"gameId"`
			DisplayName string `json:"displayName"`
		}
		if err := e.BindBody(&body); err != nil || body.GameID == "" {
			return e.BadRequestError("gameId is required.", err)
		}

		game, err := app.FindRecordById("games", body.GameID)
		if err != nil {
			return e.NotFoundError("Game not found.", err)
		}
		if game.GetString("status") != "completed" {
			return e.BadRequestError("You can challenge once the current game finishes.", nil)
		}

		uid := e.Auth.Id
		name := userDisplayName(e.Auth, body.DisplayName)
		prevWhite := spectatorEntry{ID: game.GetString("whiteId"), Name: game.GetString("whiteName")}
		prevBlack := spectatorEntry{ID: game.GetString("blackId"), Name: game.GetString("blackName")}

		champion := prevWhite
		runnerUp := prevBlack
		if game.GetString("winner") == "black" && prevBlack.ID != "" {
			champion = prevBlack
			runnerUp = prevWhite
		}

		spectators := parseSpectators(game.GetString("spectatorsJson"))
		var nextWhite, nextBlack spectatorEntry

		if uid == champion.ID {
			if runnerUp.ID == "" {
				return e.BadRequestError("No opponent available for rematch.", nil)
			}
			nextWhite = runnerUp
			nextBlack = champion
		} else {
			nextWhite = champion
			nextBlack = spectatorEntry{ID: uid, Name: name}
			nextSpecs := make([]spectatorEntry, 0, len(spectators)+1)
			for _, s := range spectators {
				if s.ID != nextWhite.ID && s.ID != nextBlack.ID {
					nextSpecs = append(nextSpecs, s)
				}
			}
			if runnerUp.ID != "" && runnerUp.ID != uid {
				nextSpecs = append(nextSpecs, runnerUp)
			}
			if len(nextSpecs) > 30 {
				nextSpecs = nextSpecs[len(nextSpecs)-30:]
			}
			spectators = nextSpecs
		}

		fen, stateJSON := initialStateForGame(normalizeGameType(game.GetString("gameType")))
		specBytes, _ := json.Marshal(spectators)

		game.Set("status", "active")
		game.Set("whiteId", nextWhite.ID)
		game.Set("whiteName", nextWhite.Name)
		game.Set("blackId", nextBlack.ID)
		game.Set("blackName", nextBlack.Name)
		game.Set("spectatorsJson", string(specBytes))
		game.Set("fen", fen)
		game.Set("movesJson", "[]")
		game.Set("stateJson", stateJSON)
		game.Set("turn", "w")
		game.Set("winner", "none")
		game.Set("endReason", "none")
		// Rematches / spectator challenges are friendly/unrated
		game.Set("isRated", false)
		game.Set("lastMoveAt", nowISO())

		if err := app.Save(game); err != nil {
			return e.InternalServerError("failed to start challenge", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"game": game})
	})

	// POST /api/ss/queue-matchmake
	grp.POST("/queue-matchmake", func(e *core.RequestEvent) error {
		var body struct {
			DisplayName string `json:"displayName"`
			GameType    string `json:"gameType"`
		}
		_ = e.BindBody(&body)

		uid := e.Auth.Id
		name := userDisplayName(e.Auth, body.DisplayName)
		gameType := normalizeGameType(body.GameType)
		myRating := userRating(e.Auth)
		cutoff := time.Now().UTC().Add(-5 * time.Minute).Format(time.RFC3339)

		candidates, _ := app.FindRecordsByFilter(
			"matchmaking_queue",
			"status = 'searching' && gameType = {:gt} && userId != {:uid} && queuedAt > {:cutoff}",
			"queuedAt",
			25,
			0,
			dbx.Params{"gt": gameType, "uid": uid, "cutoff": cutoff},
		)

		sort.Slice(candidates, func(i, j int) bool {
			di := math.Abs(float64(candidates[i].GetInt("rating") - myRating))
			dj := math.Abs(float64(candidates[j].GetInt("rating") - myRating))
			return di < dj
		})

		callerIP := strings.TrimSpace(e.RealIP())

		var best *core.Record
		var fallbackCooldown *core.Record
		for _, opp := range candidates {
			queuedAt, err := time.Parse(time.RFC3339, opp.GetString("queuedAt"))
			waitSec := 0.0
			if err == nil {
				waitSec = time.Since(queuedAt).Seconds()
			}
			maxGap := 200.0
			if waitSec > 15 {
				maxGap = 600.0
			}
			if math.Abs(float64(opp.GetInt("rating")-myRating)) <= maxGap {
				if playedRecently(app, uid, opp.GetString("userId"), quickMatchRematchCooldown) {
					if fallbackCooldown == nil {
						fallbackCooldown = opp
					}
					continue
				}
				best = opp
				break
			}
		}
		if best == nil {
			best = fallbackCooldown
		}

		if best != nil {
			gamesCol, err := app.FindCollectionByNameOrId("games")
			if err != nil {
				return e.InternalServerError("games collection missing", err)
			}
			fen, stateJSON := initialStateForGame(gameType)

			coin, _ := rand.Int(rand.Reader, big.NewInt(2))
			callerIsWhite := coin != nil && coin.Int64() == 0

			oppID := best.GetString("userId")
			oppIP := strings.TrimSpace(best.GetString("clientIp"))
			sameIP := callerIP != "" && oppIP != "" && callerIP == oppIP
			overDailyPairCap := countRatedGamesBetweenToday(app, uid, oppID) >= maxRatedGamesPerPairPerDay
			isRated := !sameIP && !overDailyPairCap

			whiteID, whiteName := uid, name
			blackID, blackName := oppID, best.GetString("displayName")
			if !callerIsWhite {
				whiteID, whiteName, blackID, blackName = blackID, blackName, whiteID, whiteName
			}

			game := core.NewRecord(gamesCol)
			game.Set("roomCode", "")
			game.Set("gameType", gameType)
			game.Set("status", "active")
			game.Set("whiteId", whiteID)
			game.Set("blackId", blackID)
			game.Set("whiteName", whiteName)
			game.Set("blackName", blackName)
			game.Set("fen", fen)
			game.Set("movesJson", "[]")
			game.Set("stateJson", stateJSON)
			game.Set("spectatorsJson", "[]")
			game.Set("turn", "w")
			game.Set("winner", "none")
			game.Set("endReason", "none")
			game.Set("isRated", isRated)
			game.Set("lastMoveAt", nowISO())

			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to create matched game", err)
			}

			best.Set("status", "matched")
			best.Set("gameId", game.Id)
			_ = app.Save(best)

			if ownQueue, _ := app.FindFirstRecordByFilter("matchmaking_queue", "userId = {:uid}", dbx.Params{"uid": uid}); ownQueue != nil {
				_ = app.Delete(ownQueue)
			}

			return e.JSON(http.StatusOK, map[string]any{"matched": true, "game": game})
		}

		qCol, err := app.FindCollectionByNameOrId("matchmaking_queue")
		if err != nil {
			return e.InternalServerError("queue collection missing", err)
		}
		rec, _ := app.FindFirstRecordByFilter("matchmaking_queue", "userId = {:uid}", dbx.Params{"uid": uid})
		if rec == nil {
			rec = core.NewRecord(qCol)
		}
		gp := e.Auth.GetInt("gamesPlayed")
		wr := 0.5
		if gp > 0 {
			wr = float64(e.Auth.GetInt("wins")) / float64(gp)
		}
		rec.Set("userId", uid)
		rec.Set("gameType", gameType)
		rec.Set("displayName", name)
		rec.Set("rating", myRating)
		rec.Set("winRate", wr)
		rec.Set("status", "searching")
		rec.Set("gameId", "")
		rec.Set("queuedAt", nowISO())
		rec.Set("clientIp", callerIP)

		if err := app.Save(rec); err != nil {
			return e.InternalServerError("failed to join queue", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"matched": false, "queueId": rec.Id})
	})

	// POST /api/ss/cancel-matchmake
	grp.POST("/cancel-matchmake", func(e *core.RequestEvent) error {
		if rec, _ := app.FindFirstRecordByFilter("matchmaking_queue", "userId = {:uid}", dbx.Params{"uid": e.Auth.Id}); rec != nil {
			_ = app.Delete(rec)
		}
		return e.JSON(http.StatusOK, map[string]any{"cancelled": true})
	})

	// POST /api/ss/submit-move
	grp.POST("/submit-move", func(e *core.RequestEvent) error {
		var body struct {
			GameID    string        `json:"gameId"`
			From      string        `json:"from"`
			To        string        `json:"to"`
			Promotion string        `json:"promotion"`
			Row       int           `json:"row"`
			Col       int           `json:"col"`
			Move      *CheckersMove `json:"move"`
		}
		if err := e.BindBody(&body); err != nil || body.GameID == "" {
			return e.BadRequestError("gameId is required.", err)
		}

		game, err := app.FindRecordById("games", body.GameID)
		if err != nil {
			return e.NotFoundError("Game not found.", err)
		}
		if game.GetString("status") != "active" {
			return e.BadRequestError("Game is not active.", nil)
		}

		expectedPlayer := game.GetString("whiteId")
		if game.GetString("turn") == "b" {
			expectedPlayer = game.GetString("blackId")
		}
		if e.Auth.Id != expectedPlayer {
			return e.ForbiddenError("It is not your turn.", nil)
		}

		gameType := normalizeGameType(game.GetString("gameType"))

		switch gameType {
		case "reversi":
			state := newReversiState()
			if raw := game.GetString("stateJson"); raw != "" {
				_ = json.Unmarshal([]byte(raw), &state)
			}
			next, err := applyReversiMoveGo(state, body.Row, body.Col)
			if err != nil {
				return e.BadRequestError(err.Error(), nil)
			}
			b, _ := json.Marshal(next)
			status := "active"
			winner := "none"
			endReason := "none"
			if next.GameOver {
				status = "completed"
				endReason = "disc_count"
				if next.Winner != nil {
					if *next.Winner == "B" {
						winner = "white"
					} else if *next.Winner == "W" {
						winner = "black"
					} else {
						winner = "draw"
					}
				}
			}
			turn := "w"
			if next.Turn == "W" {
				turn = "b"
			}
			game.Set("stateJson", string(b))
			game.Set("turn", turn)
			game.Set("status", status)
			game.Set("winner", winner)
			game.Set("endReason", endReason)
			game.Set("lastMoveAt", nowISO())
			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to save move", err)
			}
			if status == "completed" {
				recordGameOutcome(app, game, winner)
			}
			return e.JSON(http.StatusOK, map[string]any{"game": game})

		case "connect4":
			state := newConnect4State()
			if raw := game.GetString("stateJson"); raw != "" {
				_ = json.Unmarshal([]byte(raw), &state)
			}
			next, err := applyConnect4MoveGo(state, body.Col)
			if err != nil {
				return e.BadRequestError(err.Error(), nil)
			}
			b, _ := json.Marshal(next)
			status := "active"
			winner := "none"
			endReason := "none"
			if next.GameOver {
				status = "completed"
				if next.Winner != nil {
					if *next.Winner == "R" {
						winner = "white"
						endReason = "connect_four"
					} else if *next.Winner == "Y" {
						winner = "black"
						endReason = "connect_four"
					} else {
						winner = "draw"
						endReason = "draw"
					}
				}
			}
			turn := "w"
			if next.Turn == "Y" {
				turn = "b"
			}
			game.Set("stateJson", string(b))
			game.Set("turn", turn)
			game.Set("status", status)
			game.Set("winner", winner)
			game.Set("endReason", endReason)
			game.Set("lastMoveAt", nowISO())
			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to save move", err)
			}
			if status == "completed" {
				recordGameOutcome(app, game, winner)
			}
			return e.JSON(http.StatusOK, map[string]any{"game": game})

		case "checkers":
			if body.Move == nil {
				return e.BadRequestError("Checkers move is required.", nil)
			}
			state := newCheckersState()
			if raw := game.GetString("stateJson"); raw != "" {
				_ = json.Unmarshal([]byte(raw), &state)
			}
			next, err := applyCheckersMoveGo(state, *body.Move)
			if err != nil {
				return e.BadRequestError(err.Error(), nil)
			}
			b, _ := json.Marshal(next)
			status := "active"
			winner := "none"
			endReason := "none"
			if next.GameOver {
				status = "completed"
				endReason = "no_moves"
				if next.Winner != nil && *next.Winner == "R" {
					winner = "white"
				} else {
					winner = "black"
				}
			}
			turn := "w"
			if next.Turn == "B" {
				turn = "b"
			}
			game.Set("stateJson", string(b))
			game.Set("turn", turn)
			game.Set("status", status)
			game.Set("winner", winner)
			game.Set("endReason", endReason)
			game.Set("lastMoveAt", nowISO())
			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to save move", err)
			}
			if status == "completed" {
				recordGameOutcome(app, game, winner)
			}
			return e.JSON(http.StatusOK, map[string]any{"game": game})

		default:
			if body.From == "" || body.To == "" {
				return e.BadRequestError("from and to are required.", nil)
			}
			promo := body.Promotion
			if promo == "" {
				promo = "q"
			}

			var prevMoves []string
			_ = json.Unmarshal([]byte(game.GetString("movesJson")), &prevMoves)

			cg := chess.NewGame()
			alg := chess.AlgebraicNotation{}
			for _, san := range prevMoves {
				m, err := alg.Decode(cg.Position(), san)
				if err != nil {
					return e.InternalServerError("corrupted game history", err)
				}
				if err := cg.Move(m); err != nil {
					return e.InternalServerError("corrupted game history", err)
				}
			}

			uci := chess.UCINotation{}
			var chosen *chess.Move
			for _, cand := range []string{body.From + body.To, body.From + body.To + promo} {
				if m, err := uci.Decode(cg.Position(), cand); err == nil {
					chosen = m
					break
				}
			}
			if chosen == nil {
				return e.BadRequestError("Illegal move.", nil)
			}

			sanStr := alg.Encode(cg.Position(), chosen)
			if err := cg.Move(chosen); err != nil {
				return e.BadRequestError("Illegal move.", err)
			}
			prevMoves = append(prevMoves, sanStr)
			movesBytes, _ := json.Marshal(prevMoves)

			status := "active"
			winner := "none"
			endReason := "none"

			switch cg.Outcome() {
			case chess.WhiteWon:
				status = "completed"
				winner = "white"
				endReason = "checkmate"
			case chess.BlackWon:
				status = "completed"
				winner = "black"
				endReason = "checkmate"
			case chess.Draw:
				status = "completed"
				winner = "draw"
				switch cg.Method() {
				case chess.Stalemate:
					endReason = "stalemate"
				case chess.InsufficientMaterial:
					endReason = "insufficient_material"
				case chess.ThreefoldRepetition:
					endReason = "threefold_repetition"
				case chess.FiftyMoveRule:
					endReason = "fifty_move_rule"
				default:
					endReason = "draw"
				}
			}

			turn := "w"
			if cg.Position().Turn() == chess.Black {
				turn = "b"
			}

			game.Set("fen", cg.Position().String())
			game.Set("movesJson", string(movesBytes))
			game.Set("turn", turn)
			game.Set("status", status)
			game.Set("winner", winner)
			game.Set("endReason", endReason)
			game.Set("lastMoveAt", nowISO())

			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to save move", err)
			}
			if status == "completed" {
				recordGameOutcome(app, game, winner)
			}
			return e.JSON(http.StatusOK, map[string]any{"game": game})
		}
	})

	// POST /api/ss/resign-game
	grp.POST("/resign-game", func(e *core.RequestEvent) error {
		var body struct {
			GameID string `json:"gameId"`
		}
		if err := e.BindBody(&body); err != nil || body.GameID == "" {
			return e.BadRequestError("gameId is required.", err)
		}
		game, err := app.FindRecordById("games", body.GameID)
		if err != nil {
			return e.NotFoundError("Game not found.", err)
		}

		st := game.GetString("status")
		if st != "active" && st != "waiting" {
			return e.JSON(http.StatusOK, map[string]any{"game": game})
		}
		uid := e.Auth.Id
		if uid != game.GetString("whiteId") && uid != game.GetString("blackId") {
			return e.ForbiddenError("Not a participant in this game.", nil)
		}

		if st == "waiting" {
			game.Set("status", "abandoned")
			game.Set("winner", "none")
			game.Set("endReason", "abandoned")
			game.Set("lastMoveAt", nowISO())
			_ = app.Save(game)
			return e.JSON(http.StatusOK, map[string]any{"game": game})
		}

		// Anti-boosting: abort early resignations (< 6 moves) without awarding a win or rating
		if countGameMoves(game) < minMovesForRatedResign {
			game.Set("status", "abandoned")
			game.Set("winner", "none")
			game.Set("endReason", "aborted")
			game.Set("lastMoveAt", nowISO())
			if err := app.Save(game); err != nil {
				return e.InternalServerError("failed to abort game", err)
			}
			return e.JSON(http.StatusOK, map[string]any{"game": game})
		}

		winner := "white"
		if game.GetString("whiteId") == uid {
			winner = "black"
		}
		game.Set("status", "completed")
		game.Set("winner", winner)
		game.Set("endReason", "resign")
		game.Set("lastMoveAt", nowISO())
		if err := app.Save(game); err != nil {
			return e.InternalServerError("failed to resign game", err)
		}
		recordGameOutcome(app, game, winner)
		return e.JSON(http.StatusOK, map[string]any{"game": game})
	})

	// POST /api/ss/record-ai-result
	grp.POST("/record-ai-result", func(e *core.RequestEvent) error {
		var body struct {
			Difficulty  string `json:"difficulty"`
			Outcome     string `json:"outcome"`
			DisplayName string `json:"displayName"`
		}
		if err := e.BindBody(&body); err != nil {
			return e.BadRequestError("invalid payload", err)
		}
		diff := strings.ToLower(strings.TrimSpace(body.Difficulty))
		outcome := strings.ToLower(strings.TrimSpace(body.Outcome))
		if !allowedAiCategories[diff] {
			return e.BadRequestError("Invalid difficulty category.", nil)
		}
		if outcome != "win" && outcome != "loss" && outcome != "draw" {
			return e.BadRequestError("Invalid outcome.", nil)
		}
		stat, err := upsertCategoryStat(app, e.Auth.Id, userDisplayName(e.Auth, body.DisplayName), diff, outcome, nil)
		if err != nil {
			return e.InternalServerError("failed to save stat", err)
		}
		return e.JSON(http.StatusOK, map[string]any{"stat": stat})
	})

	// POST /api/ss/online-coach
	grp.POST("/online-coach", func(e *core.RequestEvent) error {
		var body struct {
			Prompt string `json:"prompt"`
		}
		if err := e.BindBody(&body); err != nil || strings.TrimSpace(body.Prompt) == "" {
			return e.BadRequestError("Prompt is required.", err)
		}
		coachURL := strings.TrimSpace(os.Getenv("COACH_API_URL"))
		coachKey := strings.TrimSpace(os.Getenv("COACH_API_KEY"))
		coachModel := strings.TrimSpace(os.Getenv("COACH_MODEL"))
		if coachModel == "" {
			coachModel = "gpt-4o-mini"
		}
		if coachURL == "" || coachKey == "" {
			return e.JSON(http.StatusServiceUnavailable, map[string]any{
				"error": "Online AI Coach is not configured yet (set COACH_API_URL and COACH_API_KEY).",
			})
		}

		reqBody, _ := json.Marshal(map[string]any{
			"model": coachModel,
			"messages": []map[string]string{
				{
					"role":    "system",
					"content": "You are a warm, beginner-friendly British chess coach at an old English pub. Use ONLY the facts given—never invent captures, checks, or squares. Speak in plain everyday English: NEVER use chess notation like Bxh3, Nxe5, or O-O; always name the piece and square. Vary your phrasing every move. Reply with 1 concise plain-text sentence (under 24 words, no quotes, no markdown).",
				},
				{"role": "user", "content": body.Prompt},
			},
			"temperature": 0.65,
			"max_tokens":  72,
		})

		req, err := http.NewRequestWithContext(e.Request.Context(), http.MethodPost, coachURL, bytes.NewReader(reqBody))
		if err != nil {
			return e.InternalServerError("failed to build coach request", err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+coachKey)

		client := &http.Client{Timeout: 12 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			return e.InternalServerError("coach request failed", err)
		}
		defer resp.Body.Close()

		rawResp, _ := io.ReadAll(resp.Body)
		var parsed struct {
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		_ = json.Unmarshal(rawResp, &parsed)
		text := ""
		if len(parsed.Choices) > 0 {
			text = strings.Trim(strings.TrimSpace(parsed.Choices[0].Message.Content), `"'`)
		}
		return e.JSON(http.StatusOK, map[string]any{"comment": text})
	})

	// 10. sync-profile-name — propagate updated display name to leaderboard_stats rows
	grp.POST("/sync-profile-name", func(e *core.RequestEvent) error {
		var body struct {
			DisplayName string `json:"displayName"`
		}
		if err := e.BindBody(&body); err != nil {
			return e.BadRequestError("invalid request body", err)
		}
		name := sanitizeName(body.DisplayName, "")
		if name == "" {
			return e.BadRequestError("Display name cannot be empty.", nil)
		}

		// Sync user record name if needed
		if e.Auth.GetString("name") != name {
			e.Auth.Set("name", name)
			if err := app.Save(e.Auth); err != nil {
				return e.InternalServerError("failed to update profile name", err)
			}
		}

		// Update all leaderboard_stats rows for this user
		stats, err := app.FindRecordsByFilter(
			"leaderboard_stats",
			"userId = {:uid}",
			"",
			100,
			0,
			dbx.Params{"uid": e.Auth.Id},
		)
		if err == nil {
			for _, rec := range stats {
				if rec.GetString("displayName") != name {
					rec.Set("displayName", name)
					_ = app.Save(rec)
				}
			}
		}

		return e.JSON(http.StatusOK, map[string]any{
			"displayName": name,
			"updatedRows": len(stats),
		})
	})
}
