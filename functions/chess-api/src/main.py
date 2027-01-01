import json
import math
import os
import random
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

import chess

DB_ID = os.environ.get("APPWRITE_DATABASE_ID", "chess_db")
PROFILES = "profiles"
GAMES = "games"
QUEUE = "matchmaking_queue"
LEADERBOARD_STATS = "leaderboard_stats"

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
ALLOWED_AI_CATEGORIES = {
    "beginner",
    "casual",
    "intermediate",
    "advanced",
    "master",
    "reversi_easy",
    "reversi_medium",
    "reversi_hard",
    "connect4_easy",
    "connect4_medium",
    "connect4_hard",
    "checkers_easy",
    "checkers_medium",
    "checkers_hard",
}


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def generate_room_code(length=6):
    return "".join(random.choice(CODE_ALPHABET) for _ in range(length))


def sanitize_name(raw, fallback="Guest"):
    cleaned = " ".join(str(raw or "").strip().split())[:32]
    return cleaned or fallback


def parse_json_list(raw):
    try:
        parsed = json.loads(raw or "[]")
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def compute_elo(rating_a, rating_b, score_a, k_factor=32):
    expected_a = 1.0 / (1.0 + math.pow(10.0, (rating_b - rating_a) / 400.0))
    expected_b = 1.0 - expected_a
    score_b = 1.0 - score_a
    next_a = max(100, round(rating_a + k_factor * (score_a - expected_a)))
    next_b = max(100, round(rating_b + k_factor * (score_b - expected_b)))
    return next_a, next_b


_RESOLVED_ENDPOINT = None


class TablesClient:
    def __init__(self, endpoints, project_id, api_key):
        self.endpoints = [e.rstrip("/") for e in endpoints if e]
        self.project_id = project_id
        self.api_key = api_key

    def _request(self, method, path, payload=None, query_params=None):
        global _RESOLVED_ENDPOINT

        candidates = (
            [_RESOLVED_ENDPOINT]
            if _RESOLVED_ENDPOINT
            else self.endpoints
        )
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        qs = urllib.parse.urlencode(query_params, doseq=True) if query_params else ""
        last_conn_err = None
        tried = []

        for base in candidates:
            url = f"{base}{path}"
            if qs:
                url = f"{url}?{qs}"
            req = urllib.request.Request(
                url,
                data=data,
                method=method,
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": "ScalesAndSquares-Appwrite/1.0",
                    "X-Appwrite-Project": self.project_id,
                    "X-Appwrite-Key": self.api_key,
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=8) as resp:
                    _RESOLVED_ENDPOINT = base
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw) if raw else {}
            except urllib.error.HTTPError as exc:
                # Server responded with HTTP status -> endpoint is reachable!
                _RESOLVED_ENDPOINT = base
                err_body = exc.read().decode("utf-8", errors="ignore")
                raise RuntimeError(f"HTTP {exc.code}: {err_body}") from exc
            except urllib.error.URLError as exc:
                tried.append(f"{base} ({exc.reason})")
                last_conn_err = exc
                continue

        raise RuntimeError(
            f"Could not reach Appwrite API. Tried: {'; '.join(tried)}"
        ) from last_conn_err

    def get_row(self, table_id, row_id):
        return self._request(
            "GET", f"/tablesdb/{DB_ID}/tables/{table_id}/rows/{row_id}"
        )

    def list_rows(self, table_id, queries=None):
        params = [("queries[]", q) for q in (queries or [])]
        return self._request(
            "GET", f"/tablesdb/{DB_ID}/tables/{table_id}/rows", query_params=params
        )

    def create_row(self, table_id, row_id, data):
        return self._request(
            "POST",
            f"/tablesdb/{DB_ID}/tables/{table_id}/rows",
            payload={"rowId": row_id, "data": data},
        )

    def update_row(self, table_id, row_id, data):
        return self._request(
            "PATCH",
            f"/tablesdb/{DB_ID}/tables/{table_id}/rows/{row_id}",
            payload={"data": data},
        )

    def upsert_row(self, table_id, row_id, data):
        try:
            return self.update_row(table_id, row_id, data)
        except Exception:
            return self.create_row(table_id, row_id, data)

    def delete_row(self, table_id, row_id):
        return self._request(
            "DELETE", f"/tablesdb/{DB_ID}/tables/{table_id}/rows/{row_id}"
        )


def q_equal(attr, val):
    return json.dumps({"method": "equal", "attribute": attr, "values": [val]})


def q_greater_than(attr, val):
    return json.dumps({"method": "greaterThan", "attribute": attr, "values": [val]})


def q_limit(val):
    return json.dumps({"method": "limit", "values": [val]})


def get_or_create_profile(db, user_id, requested_name=None):
    try:
        existing = db.get_row(PROFILES, user_id)
        if requested_name and sanitize_name(requested_name) != existing.get("displayName"):
            return db.update_row(
                PROFILES,
                user_id,
                {"displayName": sanitize_name(requested_name, existing.get("displayName", "Player"))},
            )
        return existing
    except Exception:
        return db.create_row(
            PROFILES,
            user_id,
            {
                "displayName": sanitize_name(requested_name, f"Player-{user_id[-4:]}"),
                "wins": 0,
                "losses": 0,
                "draws": 0,
                "rating": 1200,
                "gamesPlayed": 0,
            },
        )


def upsert_category_stat(db, user_id, display_name, category, outcome, next_rating=None):
    row_id = f"{user_id}_{category}"[:36]
    try:
        current = db.get_row(LEADERBOARD_STATS, row_id)
    except Exception:
        current = None

    wins = (current.get("wins", 0) if current else 0) + (1 if outcome == "win" else 0)
    losses = (current.get("losses", 0) if current else 0) + (1 if outcome == "loss" else 0)
    draws = (current.get("draws", 0) if current else 0) + (1 if outcome == "draw" else 0)
    games_played = wins + losses + draws
    win_rate = round(wins / games_played, 4) if games_played > 0 else 0.0
    rating = next_rating if next_rating is not None else (current.get("rating", 1200) if current else 1200)

    return db.upsert_row(
        LEADERBOARD_STATS,
        row_id,
        {
            "userId": user_id,
            "displayName": sanitize_name(
                display_name, (current or {}).get("displayName", "Player")
            ),
            "category": category,
            "wins": wins,
            "losses": losses,
            "draws": draws,
            "gamesPlayed": games_played,
            "winRate": win_rate,
            "rating": rating,
        },
    )


def record_game_outcome(db, game, winner):
    white_id = game.get("whiteId")
    black_id = game.get("blackId")
    if not white_id or not black_id or winner not in ("white", "black", "draw"):
        return

    white_profile = get_or_create_profile(db, white_id, game.get("whiteName"))
    black_profile = get_or_create_profile(db, black_id, game.get("blackName"))

    white_score = 1.0 if winner == "white" else (0.5 if winner == "draw" else 0.0)
    if game.get("isRated"):
        next_white_rating, next_black_rating = compute_elo(
            white_profile.get("rating", 1200),
            black_profile.get("rating", 1200),
            white_score,
        )
    else:
        next_white_rating = white_profile.get("rating", 1200)
        next_black_rating = black_profile.get("rating", 1200)

    db.update_row(
        PROFILES,
        white_id,
        {
            "wins": white_profile.get("wins", 0) + (1 if winner == "white" else 0),
            "losses": white_profile.get("losses", 0) + (1 if winner == "black" else 0),
            "draws": white_profile.get("draws", 0) + (1 if winner == "draw" else 0),
            "gamesPlayed": white_profile.get("gamesPlayed", 0) + 1,
            "rating": next_white_rating,
        },
    )
    db.update_row(
        PROFILES,
        black_id,
        {
            "wins": black_profile.get("wins", 0) + (1 if winner == "black" else 0),
            "losses": black_profile.get("losses", 0) + (1 if winner == "white" else 0),
            "draws": black_profile.get("draws", 0) + (1 if winner == "draw" else 0),
            "gamesPlayed": black_profile.get("gamesPlayed", 0) + 1,
            "rating": next_black_rating,
        },
    )
    upsert_category_stat(
        db,
        white_id,
        white_profile.get("displayName", "White"),
        "pvp",
        "win" if winner == "white" else ("loss" if winner == "black" else "draw"),
        next_white_rating,
    )
    upsert_category_stat(
        db,
        black_id,
        black_profile.get("displayName", "Black"),
        "pvp",
        "win" if winner == "black" else ("loss" if winner == "white" else "draw"),
        next_black_rating,
    )


def main(context):
    headers = {k.lower(): v for k, v in (context.req.headers or {}).items()}
    user_id = headers.get("x-appwrite-user-id")
    if not user_id:
        return context.res.json({"error": "Authentication required."}, 401)

    raw_endpoint = os.environ.get("APPWRITE_FUNCTION_API_ENDPOINT", "").strip()
    custom_endpoint = os.environ.get("APPWRITE_ENDPOINT", "").strip()
    endpoints = []
    for candidate in (
        custom_endpoint,
        "http://appwrite/v1",
        "http://traefik/v1",
        "https://dragontek.io/v1",
        raw_endpoint,
    ):
        if candidate and candidate not in endpoints:
            endpoints.append(candidate)

    project_id = os.environ.get("APPWRITE_FUNCTION_PROJECT_ID", "")
    api_key = headers.get("x-appwrite-key") or os.environ.get("APPWRITE_API_KEY", "")

    db = TablesClient(endpoints, project_id, api_key)

    raw_body = context.req.body
    try:
        body = (
            json.loads(raw_body)
            if isinstance(raw_body, str) and raw_body.strip()
            else (raw_body if isinstance(raw_body, dict) else {})
        )
    except Exception:
        return context.res.json({"error": "Invalid JSON payload."}, 400)

    action = body.get("action")

    try:
        if action == "ensure-profile":
            profile = get_or_create_profile(db, user_id, body.get("displayName"))
            return context.res.json({"profile": profile})

        if action == "create-room":
            profile = get_or_create_profile(db, user_id, body.get("displayName"))
            board = chess.Board()
            room_code = generate_room_code()

            for _ in range(3):
                existing = db.list_rows(
                    GAMES, [q_equal("roomCode", room_code), q_limit(1)]
                )
                if existing.get("total", 0) == 0:
                    break
                room_code = generate_room_code()

            game = db.create_row(
                GAMES,
                "unique()",
                {
                    "roomCode": room_code,
                    "status": "waiting",
                    "whiteId": user_id,
                    "blackId": None,
                    "whiteName": profile.get("displayName", "Player"),
                    "blackName": None,
                    "fen": board.fen(),
                    "movesJson": "[]",
                    "spectatorsJson": "[]",
                    "turn": "w",
                    "winner": "none",
                    "endReason": "none",
                    "isRated": bool(body.get("isRated", False)),
                    "lastMoveAt": now_iso(),
                },
            )
            return context.res.json({"game": game})

        if action == "join-room":
            code = str(body.get("roomCode") or "").strip().upper()
            if not code:
                return context.res.json({"error": "Room code is required."}, 400)

            found = db.list_rows(GAMES, [q_equal("roomCode", code), q_limit(1)])
            rows = found.get("rows", [])
            if not rows:
                return context.res.json({"error": f'Room "{code}" not found.'}, 404)

            game = rows[0]
            if game.get("whiteId") == user_id or game.get("blackId") == user_id:
                role = "white" if game.get("whiteId") == user_id else "black"
                return context.res.json({"game": game, "role": role})

            profile = get_or_create_profile(db, user_id, body.get("displayName"))

            if game.get("status") == "waiting" and not game.get("blackId"):
                spectators = [
                    s
                    for s in parse_json_list(game.get("spectatorsJson"))
                    if s.get("id") != user_id
                ]
                updated = db.update_row(
                    GAMES,
                    game["$id"],
                    {
                        "blackId": user_id,
                        "blackName": profile.get("displayName", "Player"),
                        "spectatorsJson": json.dumps(spectators),
                        "status": "active",
                        "lastMoveAt": now_iso(),
                    },
                )
                return context.res.json({"game": updated, "role": "black"})

            spectators = parse_json_list(game.get("spectatorsJson"))
            spectators = [s for s in spectators if s.get("id") != user_id]
            spectators.append(
                {"id": user_id, "name": profile.get("displayName", "Spectator")}
            )
            updated = db.update_row(
                GAMES,
                game["$id"],
                {"spectatorsJson": json.dumps(spectators[-30:])},
            )
            return context.res.json({"game": updated, "role": "spectator"})

        if action == "challenge-winner":
            game_id = body.get("gameId")
            if not game_id:
                return context.res.json({"error": "gameId is required."}, 400)

            game = db.get_row(GAMES, game_id)
            if game.get("status") != "completed":
                return context.res.json(
                    {"error": "You can challenge once the current game finishes."}, 409
                )

            profile = get_or_create_profile(db, user_id, body.get("displayName"))
            prev_white = {"id": game.get("whiteId"), "name": game.get("whiteName", "White")}
            prev_black = {"id": game.get("blackId"), "name": game.get("blackName") or "Black"}

            champion = prev_black if (game.get("winner") == "black" and prev_black["id"]) else prev_white
            runner_up = prev_black if champion["id"] == prev_white["id"] else prev_white
            spectators = parse_json_list(game.get("spectatorsJson"))

            if user_id == champion["id"]:
                if not runner_up["id"]:
                    return context.res.json({"error": "No opponent available for rematch."}, 400)
                next_white, next_black = runner_up, champion
            else:
                next_white = champion
                next_black = {"id": user_id, "name": profile.get("displayName", "Challenger")}
                spectators = [
                    s
                    for s in spectators
                    if s.get("id") not in (next_white["id"], next_black["id"])
                ]
                if runner_up["id"] and runner_up["id"] != user_id:
                    spectators.append(runner_up)

            board = chess.Board()
            updated = db.update_row(
                GAMES,
                game_id,
                {
                    "status": "active",
                    "whiteId": next_white["id"],
                    "whiteName": next_white["name"],
                    "blackId": next_black["id"],
                    "blackName": next_black["name"],
                    "spectatorsJson": json.dumps(spectators[-30:]),
                    "fen": board.fen(),
                    "movesJson": "[]",
                    "turn": "w",
                    "winner": "none",
                    "endReason": "none",
                    "lastMoveAt": now_iso(),
                },
            )
            return context.res.json({"game": updated})

        if action == "queue-matchmake":
            profile = get_or_create_profile(db, user_id, body.get("displayName"))
            now = datetime.now(timezone.utc)
            cutoff = (now - timedelta(minutes=5)).isoformat().replace("+00:00", "Z")

            candidates = db.list_rows(
                QUEUE,
                [
                    q_equal("status", "searching"),
                    q_greater_than("queuedAt", cutoff),
                    q_limit(25),
                ],
            )
            opponents = [
                r for r in candidates.get("rows", []) if r.get("userId") != user_id
            ]
            opponents.sort(
                key=lambda r: abs(r.get("rating", 1200) - profile.get("rating", 1200))
            )

            best = None
            for opp in opponents:
                try:
                    queued_dt = datetime.fromisoformat(
                        str(opp.get("queuedAt", "")).replace("Z", "+00:00")
                    )
                    wait_sec = (now - queued_dt).total_seconds()
                except Exception:
                    wait_sec = 0
                max_gap = 600 if wait_sec > 15 else 200
                if abs(opp.get("rating", 1200) - profile.get("rating", 1200)) <= max_gap:
                    best = opp
                    break

            if best:
                board = chess.Board()
                caller_is_white = random.random() < 0.5
                white = (
                    {"id": user_id, "name": profile.get("displayName", "Player")}
                    if caller_is_white
                    else {"id": best["userId"], "name": best.get("displayName", "Player")}
                )
                black = (
                    {"id": best["userId"], "name": best.get("displayName", "Player")}
                    if caller_is_white
                    else {"id": user_id, "name": profile.get("displayName", "Player")}
                )

                game = db.create_row(
                    GAMES,
                    "unique()",
                    {
                        "roomCode": None,
                        "status": "active",
                        "whiteId": white["id"],
                        "blackId": black["id"],
                        "whiteName": white["name"],
                        "blackName": black["name"],
                        "fen": board.fen(),
                        "movesJson": "[]",
                        "spectatorsJson": "[]",
                        "turn": "w",
                        "winner": "none",
                        "endReason": "none",
                        "isRated": True,
                        "lastMoveAt": now_iso(),
                    },
                )
                db.update_row(
                    QUEUE,
                    best["$id"],
                    {"status": "matched", "gameId": game["$id"]},
                )
                try:
                    db.delete_row(QUEUE, user_id)
                except Exception:
                    pass
                return context.res.json({"matched": True, "game": game})

            games_played = profile.get("gamesPlayed", 0)
            win_rate = (
                profile.get("wins", 0) / games_played if games_played > 0 else 0.5
            )
            db.upsert_row(
                QUEUE,
                user_id,
                {
                    "userId": user_id,
                    "displayName": profile.get("displayName", "Player"),
                    "rating": profile.get("rating", 1200),
                    "winRate": win_rate,
                    "status": "searching",
                    "gameId": None,
                    "queuedAt": now_iso(),
                },
            )
            return context.res.json({"matched": False, "queueId": user_id})

        if action == "cancel-matchmake":
            try:
                db.delete_row(QUEUE, user_id)
            except Exception:
                pass
            return context.res.json({"cancelled": True})

        if action == "submit-move":
            game_id = body.get("gameId")
            from_sq = body.get("from")
            to_sq = body.get("to")
            promotion = body.get("promotion") or "q"

            if not game_id or not from_sq or not to_sq:
                return context.res.json(
                    {"error": "gameId, from, and to are required."}, 400
                )

            game = db.get_row(GAMES, game_id)
            if game.get("status") != "active":
                return context.res.json({"error": "Game is not active."}, 409)

            expected_player = (
                game.get("whiteId") if game.get("turn") == "w" else game.get("blackId")
            )
            if user_id != expected_player:
                return context.res.json({"error": "It is not your turn."}, 403)

            board = chess.Board()
            previous_moves = parse_json_list(game.get("movesJson"))
            for san in previous_moves:
                board.push_san(san)

            uci_base = f"{from_sq}{to_sq}"
            move = None
            for candidate_uci in (uci_base, f"{uci_base}{promotion}"):
                try:
                    parsed = chess.Move.from_uci(candidate_uci)
                    if parsed in board.legal_moves:
                        move = parsed
                        break
                except Exception:
                    continue

            if move is None:
                return context.res.json({"error": "Illegal move."}, 400)

            san_str = board.san(move)
            board.push(move)
            previous_moves.append(san_str)

            status = "active"
            winner = "none"
            end_reason = "none"

            if board.is_checkmate():
                status = "completed"
                winner = "white" if board.turn == chess.BLACK else "black"
                end_reason = "checkmate"
            elif board.is_stalemate():
                status = "completed"
                winner = "draw"
                end_reason = "stalemate"
            elif board.is_insufficient_material():
                status = "completed"
                winner = "draw"
                end_reason = "insufficient_material"
            elif board.can_claim_threefold_repetition():
                status = "completed"
                winner = "draw"
                end_reason = "threefold_repetition"
            elif board.can_claim_fifty_moves():
                status = "completed"
                winner = "draw"
                end_reason = "fifty_move_rule"

            updated = db.update_row(
                GAMES,
                game_id,
                {
                    "fen": board.fen(),
                    "movesJson": json.dumps(previous_moves),
                    "turn": "w" if board.turn == chess.WHITE else "b",
                    "status": status,
                    "winner": winner,
                    "endReason": end_reason,
                    "lastMoveAt": now_iso(),
                },
            )
            if status == "completed":
                record_game_outcome(db, updated, winner)

            return context.res.json({"game": updated})

        if action == "resign-game":
            game_id = body.get("gameId")
            if not game_id:
                return context.res.json({"error": "gameId is required."}, 400)

            game = db.get_row(GAMES, game_id)
            if game.get("status") not in ("active", "waiting"):
                return context.res.json({"game": game})
            if user_id not in (game.get("whiteId"), game.get("blackId")):
                return context.res.json(
                    {"error": "Not a participant in this game."}, 403
                )

            if game.get("status") == "waiting":
                updated = db.update_row(
                    GAMES,
                    game_id,
                    {
                        "status": "abandoned",
                        "winner": "none",
                        "endReason": "abandoned",
                        "lastMoveAt": now_iso(),
                    },
                )
                return context.res.json({"game": updated})

            winner = "black" if game.get("whiteId") == user_id else "white"
            updated = db.update_row(
                GAMES,
                game_id,
                {
                    "status": "completed",
                    "winner": winner,
                    "endReason": "resign",
                    "lastMoveAt": now_iso(),
                },
            )
            record_game_outcome(db, updated, winner)
            return context.res.json({"game": updated})

        if action == "record-ai-result":
            difficulty = str(body.get("difficulty") or "").lower()
            outcome = str(body.get("outcome") or "").lower()
            if difficulty not in ALLOWED_AI_CATEGORIES:
                return context.res.json({"error": "Invalid difficulty category."}, 400)
            if outcome not in ("win", "loss", "draw"):
                return context.res.json({"error": "Invalid outcome."}, 400)

            profile = get_or_create_profile(db, user_id, body.get("displayName"))
            stat = upsert_category_stat(
                db, user_id, profile.get("displayName", "Player"), difficulty, outcome
            )
            return context.res.json({"stat": stat})

        if action == "online-coach":
            prompt = str(body.get("prompt") or "").strip()
            if not prompt:
                return context.res.json({"error": "Prompt is required."}, 400)

            coach_api_url = os.environ.get("COACH_API_URL")
            coach_api_key = os.environ.get("COACH_API_KEY")
            coach_model = os.environ.get("COACH_MODEL", "gpt-4o-mini")
            if not coach_api_url or not coach_api_key:
                return context.res.json(
                    {
                        "error": "Online AI Coach is not configured on the Appwrite function yet (set COACH_API_URL and COACH_API_KEY)."
                    },
                    503,
                )

            payload = json.dumps(
                {
                    "model": coach_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a warm, beginner-friendly British chess coach at an old English pub. Use ONLY the facts given—never invent captures, checks, or squares. Speak in plain everyday English: NEVER use chess notation like Bxh3, Nxe5, or O-O; always name the piece and square. Vary your phrasing every move. Reply with 1 concise plain-text sentence (under 24 words, no quotes, no markdown).",
                        },
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0.65,
                    "max_tokens": 72,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                coach_api_url,
                data=payload,
                method="POST",
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {coach_api_key}",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
                .strip()
                .strip('"\'')
            )
            return context.res.json({"comment": text})

        return context.res.json({"error": f"Unknown action: {action}"}, 400)
    except Exception as exc:
        context.error(str(exc))
        return context.res.json({"error": str(exc)}, 500)
