package main

import (
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func ensureField(col *core.Collection, f core.Field) bool {
	if col.Fields.GetByName(f.GetName()) != nil {
		return false
	}
	col.Fields.Add(f)
	return true
}

func ensureSchema(app core.App) error {
	// 1. Extend built-in users auth collection with game stats
	usersCol, err := app.FindCollectionByNameOrId("users")
	if err == nil && usersCol != nil {
		changed := false
		changed = ensureField(usersCol, &core.NumberField{Name: "rating"}) || changed
		changed = ensureField(usersCol, &core.NumberField{Name: "wins", OnlyInt: true}) || changed
		changed = ensureField(usersCol, &core.NumberField{Name: "losses", OnlyInt: true}) || changed
		changed = ensureField(usersCol, &core.NumberField{Name: "draws", OnlyInt: true}) || changed
		changed = ensureField(usersCol, &core.NumberField{Name: "gamesPlayed", OnlyInt: true}) || changed
		changed = ensureField(usersCol, &core.TextField{Name: "savedSessionsJson"}) || changed
		if changed {
			if err := app.Save(usersCol); err != nil {
				return err
			}
		}
	}

	// 2. games collection (Realtime SSE enabled for authenticated players & spectators)
	if _, err := app.FindCollectionByNameOrId("games"); err != nil {
		col := core.NewBaseCollection("games")
		col.ListRule = types.Pointer(`@request.auth.id != ""`)
		col.ViewRule = types.Pointer(`@request.auth.id != ""`)
		col.Fields.Add(
			&core.TextField{Name: "roomCode", Max: 12},
			&core.TextField{Name: "gameType", Max: 16},
			&core.TextField{Name: "status", Max: 16, Required: true},
			&core.TextField{Name: "whiteId", Max: 64, Required: true},
			&core.TextField{Name: "blackId", Max: 64},
			&core.TextField{Name: "whiteName", Max: 32, Required: true},
			&core.TextField{Name: "blackName", Max: 32},
			&core.TextField{Name: "fen", Max: 128},
			&core.TextField{Name: "movesJson"},
			&core.TextField{Name: "stateJson"},
			&core.TextField{Name: "spectatorsJson"},
			&core.TextField{Name: "turn", Max: 4, Required: true},
			&core.TextField{Name: "winner", Max: 12, Required: true},
			&core.TextField{Name: "endReason", Max: 32},
			&core.BoolField{Name: "isRated"},
			&core.TextField{Name: "lastMoveAt", Max: 40},
		)
		col.AddIndex("idx_games_room_code", false, "roomCode", "")
		col.AddIndex("idx_games_white", false, "whiteId", "")
		col.AddIndex("idx_games_black", false, "blackId", "")
		if err := app.Save(col); err != nil {
			return err
		}
	}

	// 3. matchmaking_queue collection
	if qCol, err := app.FindCollectionByNameOrId("matchmaking_queue"); err != nil {
		col := core.NewBaseCollection("matchmaking_queue")
		col.ListRule = types.Pointer(`@request.auth.id = userId`)
		col.ViewRule = types.Pointer(`@request.auth.id = userId`)
		col.Fields.Add(
			&core.TextField{Name: "userId", Max: 64, Required: true},
			&core.TextField{Name: "gameType", Max: 16},
			&core.TextField{Name: "displayName", Max: 32, Required: true},
			&core.NumberField{Name: "rating", OnlyInt: true},
			&core.NumberField{Name: "winRate"},
			&core.TextField{Name: "status", Max: 16, Required: true},
			&core.TextField{Name: "gameId", Max: 64},
			&core.TextField{Name: "queuedAt", Max: 40, Required: true},
			&core.TextField{Name: "clientIp", Max: 64, Hidden: true},
		)
		col.AddIndex("idx_queue_user", true, "userId", "")
		col.AddIndex("idx_queue_status", false, "status,gameType", "")
		if err := app.Save(col); err != nil {
			return err
		}
	} else if qCol != nil {
		if ensureField(qCol, &core.TextField{Name: "clientIp", Max: 64, Hidden: true}) {
			if err := app.Save(qCol); err != nil {
				return err
			}
		}
	}

	// 4. leaderboard_stats collection
	if _, err := app.FindCollectionByNameOrId("leaderboard_stats"); err != nil {
		col := core.NewBaseCollection("leaderboard_stats")
		col.ListRule = types.Pointer(`@request.auth.id != ""`)
		col.ViewRule = types.Pointer(`@request.auth.id != ""`)
		col.Fields.Add(
			&core.TextField{Name: "userId", Max: 64, Required: true},
			&core.TextField{Name: "displayName", Max: 32, Required: true},
			&core.TextField{Name: "category", Max: 24, Required: true},
			&core.NumberField{Name: "wins", OnlyInt: true},
			&core.NumberField{Name: "losses", OnlyInt: true},
			&core.NumberField{Name: "draws", OnlyInt: true},
			&core.NumberField{Name: "gamesPlayed", OnlyInt: true},
			&core.NumberField{Name: "winRate"},
			&core.NumberField{Name: "rating", OnlyInt: true},
		)
		col.AddIndex("idx_stats_user_cat", true, "userId,category", "")
		col.AddIndex("idx_stats_cat_rating", false, "category,rating,wins", "")
		if err := app.Save(col); err != nil {
			return err
		}
	}

	return nil
}
