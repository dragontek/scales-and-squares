package main

import (
	"encoding/json"
	"errors"
)

// ---------- Reversi ----------

type ReversiCoord struct {
	Row int `json:"row"`
	Col int `json:"col"`
}

type ReversiState struct {
	Board     [][]*string    `json:"board"`
	Turn      string         `json:"turn"`
	GameOver  bool           `json:"gameOver"`
	Winner    *string        `json:"winner"`
	LastMove  *ReversiCoord  `json:"lastMove"`
	LastFlips []ReversiCoord `json:"lastFlips"`
	PassedBy  *string        `json:"passedBy"`
	MoveCount int            `json:"moveCount"`
}

var reversiDirs = [8][2]int{
	{-1, -1}, {-1, 0}, {-1, 1},
	{0, -1}, {0, 1},
	{1, -1}, {1, 0}, {1, 1},
}

func strPtr(s string) *string { return &s }

func reversiOpp(p string) string {
	if p == "B" {
		return "W"
	}
	return "B"
}

func newReversiState() ReversiState {
	b := make([][]*string, 8)
	for r := 0; r < 8; r++ {
		b[r] = make([]*string, 8)
	}
	b[3][3] = strPtr("W")
	b[3][4] = strPtr("B")
	b[4][3] = strPtr("B")
	b[4][4] = strPtr("W")
	return ReversiState{
		Board:     b,
		Turn:      "B",
		GameOver:  false,
		Winner:    nil,
		LastMove:  nil,
		LastFlips: []ReversiCoord{},
		PassedBy:  nil,
		MoveCount: 0,
	}
}

func reversiFlips(board [][]*string, row, col int, player string) []ReversiCoord {
	if row < 0 || row >= 8 || col < 0 || col >= 8 || board[row][col] != nil {
		return nil
	}
	opp := reversiOpp(player)
	var flips []ReversiCoord
	for _, d := range reversiDirs {
		r, c := row+d[0], col+d[1]
		var line []ReversiCoord
		for r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c] != nil && *board[r][c] == opp {
			line = append(line, ReversiCoord{Row: r, Col: c})
			r += d[0]
			c += d[1]
		}
		if len(line) > 0 && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c] != nil && *board[r][c] == player {
			flips = append(flips, line...)
		}
	}
	return flips
}

func reversiHasMoves(board [][]*string, player string) bool {
	for r := 0; r < 8; r++ {
		for c := 0; c < 8; c++ {
			if len(reversiFlips(board, r, c, player)) > 0 {
				return true
			}
		}
	}
	return false
}

func applyReversiMoveGo(state ReversiState, row, col int) (ReversiState, error) {
	if state.GameOver {
		return state, errors.New("game is over")
	}
	flips := reversiFlips(state.Board, row, col, state.Turn)
	if len(flips) == 0 {
		return state, errors.New("illegal reversi move")
	}
	state.Board[row][col] = strPtr(state.Turn)
	for _, f := range flips {
		state.Board[f.Row][f.Col] = strPtr(state.Turn)
	}
	state.LastMove = &ReversiCoord{Row: row, Col: col}
	state.LastFlips = flips
	state.MoveCount++
	state.PassedBy = nil

	opp := reversiOpp(state.Turn)
	if reversiHasMoves(state.Board, opp) {
		state.Turn = opp
	} else if reversiHasMoves(state.Board, state.Turn) {
		state.PassedBy = strPtr(opp)
	} else {
		state.GameOver = true
		black, white := 0, 0
		for r := 0; r < 8; r++ {
			for c := 0; c < 8; c++ {
				if state.Board[r][c] != nil {
					if *state.Board[r][c] == "B" {
						black++
					} else {
						white++
					}
				}
			}
		}
		if black > white {
			state.Winner = strPtr("B")
		} else if white > black {
			state.Winner = strPtr("W")
		} else {
			state.Winner = strPtr("draw")
		}
	}
	return state, nil
}

// ---------- Connect Four ----------

type C4Coord struct {
	Row int `json:"row"`
	Col int `json:"col"`
}

type Connect4State struct {
	Board        [][]*string `json:"board"`
	Turn         string      `json:"turn"`
	GameOver     bool        `json:"gameOver"`
	Winner       *string     `json:"winner"`
	WinningCells []C4Coord   `json:"winningCells"`
	LastMove     *C4Coord    `json:"lastMove"`
	MoveCount    int         `json:"moveCount"`
}

func newConnect4State() Connect4State {
	b := make([][]*string, 6)
	for r := 0; r < 6; r++ {
		b[r] = make([]*string, 7)
	}
	return Connect4State{
		Board:        b,
		Turn:         "R",
		GameOver:     false,
		Winner:       nil,
		WinningCells: []C4Coord{},
		LastMove:     nil,
		MoveCount:    0,
	}
}

func findC4Win(board [][]*string, player string) []C4Coord {
	dirs := [4][2]int{{0, 1}, {1, 0}, {1, 1}, {1, -1}}
	for r := 0; r < 6; r++ {
		for c := 0; c < 7; c++ {
			if board[r][c] == nil || *board[r][c] != player {
				continue
			}
			for _, d := range dirs {
				cells := []C4Coord{{Row: r, Col: c}}
				for step := 1; step < 4; step++ {
					nr, nc := r+d[0]*step, c+d[1]*step
					if nr < 0 || nr >= 6 || nc < 0 || nc >= 7 || board[nr][nc] == nil || *board[nr][nc] != player {
						break
					}
					cells = append(cells, C4Coord{Row: nr, Col: nc})
				}
				if len(cells) == 4 {
					return cells
				}
			}
		}
	}
	return nil
}

func applyConnect4MoveGo(state Connect4State, col int) (Connect4State, error) {
	if state.GameOver || col < 0 || col >= 7 {
		return state, errors.New("illegal connect4 move")
	}
	dropRow := -1
	for r := 5; r >= 0; r-- {
		if state.Board[r][col] == nil {
			dropRow = r
			break
		}
	}
	if dropRow == -1 {
		return state, errors.New("column is full")
	}
	state.Board[dropRow][col] = strPtr(state.Turn)
	state.LastMove = &C4Coord{Row: dropRow, Col: col}
	state.MoveCount++

	if win := findC4Win(state.Board, state.Turn); len(win) == 4 {
		state.GameOver = true
		state.Winner = strPtr(state.Turn)
		state.WinningCells = win
	} else if state.MoveCount >= 42 {
		state.GameOver = true
		state.Winner = strPtr("draw")
	} else {
		if state.Turn == "R" {
			state.Turn = "Y"
		} else {
			state.Turn = "R"
		}
	}
	return state, nil
}

// ---------- Checkers ----------

type CheckersPiece struct {
	Color string `json:"color"`
	King  bool   `json:"king"`
}

type CheckersCoord struct {
	Row int `json:"row"`
	Col int `json:"col"`
}

type CheckersMove struct {
	From     CheckersCoord   `json:"from"`
	To       CheckersCoord   `json:"to"`
	Captures []CheckersCoord `json:"captures"`
}

type CheckersState struct {
	Board     [][]*CheckersPiece `json:"board"`
	Turn      string             `json:"turn"`
	GameOver  bool               `json:"gameOver"`
	Winner    *string            `json:"winner"`
	LastMove  *CheckersMove      `json:"lastMove"`
	MoveCount int                `json:"moveCount"`
}

func newCheckersState() CheckersState {
	b := make([][]*CheckersPiece, 8)
	for r := 0; r < 8; r++ {
		b[r] = make([]*CheckersPiece, 8)
		for c := 0; c < 8; c++ {
			if (r+c)%2 != 1 {
				continue
			}
			if r < 3 {
				b[r][c] = &CheckersPiece{Color: "B", King: false}
			} else if r > 4 {
				b[r][c] = &CheckersPiece{Color: "R", King: false}
			}
		}
	}
	return CheckersState{
		Board:     b,
		Turn:      "R",
		GameOver:  false,
		Winner:    nil,
		LastMove:  nil,
		MoveCount: 0,
	}
}

func cloneCheckersBoard(b [][]*CheckersPiece) [][]*CheckersPiece {
	next := make([][]*CheckersPiece, 8)
	for r := 0; r < 8; r++ {
		next[r] = make([]*CheckersPiece, 8)
		for c := 0; c < 8; c++ {
			if b[r][c] != nil {
				cp := *b[r][c]
				next[r][c] = &cp
			}
		}
	}
	return next
}

func checkersDirs(p *CheckersPiece) [][2]int {
	if p.King {
		return [][2]int{{-1, -1}, {-1, 1}, {1, -1}, {1, 1}}
	}
	if p.Color == "R" {
		return [][2]int{{-1, -1}, {-1, 1}}
	}
	return [][2]int{{1, -1}, {1, 1}}
}

func checkersJumpChains(board [][]*CheckersPiece, origin, cur CheckersCoord, piece *CheckersPiece, captured []CheckersCoord) []CheckersMove {
	opp := "B"
	if piece.Color == "B" {
		opp = "R"
	}
	var results []CheckersMove
	for _, d := range checkersDirs(piece) {
		mr, mc := cur.Row+d[0], cur.Col+d[1]
		lr, lc := cur.Row+d[0]*2, cur.Col+d[1]*2
		if lr < 0 || lr >= 8 || lc < 0 || lc >= 8 {
			continue
		}
		if board[mr][mc] == nil || board[mr][mc].Color != opp || board[lr][lc] != nil {
			continue
		}
		nextBoard := cloneCheckersBoard(board)
		nextBoard[cur.Row][cur.Col] = nil
		nextBoard[mr][mc] = nil
		promoted := piece.King || (piece.Color == "R" && lr == 0) || (piece.Color == "B" && lr == 7)
		movedPiece := &CheckersPiece{Color: piece.Color, King: promoted}
		nextBoard[lr][lc] = movedPiece

		nextCaps := append(append([]CheckersCoord{}, captured...), CheckersCoord{Row: mr, Col: mc})
		if !piece.King && promoted {
			results = append(results, CheckersMove{From: origin, To: CheckersCoord{Row: lr, Col: lc}, Captures: nextCaps})
		} else {
			further := checkersJumpChains(nextBoard, origin, CheckersCoord{Row: lr, Col: lc}, movedPiece, nextCaps)
			if len(further) > 0 {
				results = append(results, further...)
			} else {
				results = append(results, CheckersMove{From: origin, To: CheckersCoord{Row: lr, Col: lc}, Captures: nextCaps})
			}
		}
	}
	return results
}

func legalCheckersMoves(board [][]*CheckersPiece, color string) []CheckersMove {
	var jumps []CheckersMove
	var slides []CheckersMove
	for r := 0; r < 8; r++ {
		for c := 0; c < 8; c++ {
			p := board[r][c]
			if p == nil || p.Color != color {
				continue
			}
			origin := CheckersCoord{Row: r, Col: c}
			pieceJumps := checkersJumpChains(board, origin, origin, p, nil)
			if len(pieceJumps) > 0 {
				jumps = append(jumps, pieceJumps...)
			} else if len(jumps) == 0 {
				for _, d := range checkersDirs(p) {
					nr, nc := r+d[0], c+d[1]
					if nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] == nil {
						slides = append(slides, CheckersMove{From: origin, To: CheckersCoord{Row: nr, Col: nc}, Captures: []CheckersCoord{}})
					}
				}
			}
		}
	}
	if len(jumps) > 0 {
		return jumps
	}
	return slides
}

func applyCheckersMoveGo(state CheckersState, move CheckersMove) (CheckersState, error) {
	if state.GameOver {
		return state, errors.New("game is over")
	}
	legal := legalCheckersMoves(state.Board, state.Turn)
	var matched *CheckersMove
	for i := range legal {
		m := &legal[i]
		if m.From == move.From && m.To == move.To && len(m.Captures) == len(move.Captures) {
			matched = m
			break
		}
	}
	if matched == nil {
		return state, errors.New("illegal checkers move")
	}

	piece := state.Board[matched.From.Row][matched.From.Col]
	promoted := piece.King || (piece.Color == "R" && matched.To.Row == 0) || (piece.Color == "B" && matched.To.Row == 7)
	state.Board[matched.From.Row][matched.From.Col] = nil
	for _, capCoord := range matched.Captures {
		state.Board[capCoord.Row][capCoord.Col] = nil
	}
	state.Board[matched.To.Row][matched.To.Col] = &CheckersPiece{Color: piece.Color, King: promoted}
	state.LastMove = matched
	state.MoveCount++

	nextTurn := "B"
	if state.Turn == "B" {
		nextTurn = "R"
	}
	if len(legalCheckersMoves(state.Board, nextTurn)) == 0 {
		state.GameOver = true
		state.Winner = strPtr(state.Turn)
	} else {
		state.Turn = nextTurn
	}
	return state, nil
}

func initialStateForGame(gameType string) (fen string, stateJson string) {
	switch gameType {
	case "reversi":
		b, _ := json.Marshal(newReversiState())
		return "reversi", string(b)
	case "connect4":
		b, _ := json.Marshal(newConnect4State())
		return "connect4", string(b)
	case "checkers":
		b, _ := json.Marshal(newCheckersState())
		return "checkers", string(b)
	default:
		return "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", ""
	}
}
