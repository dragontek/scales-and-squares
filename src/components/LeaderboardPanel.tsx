import { useCallback, useEffect, useState } from 'react'
import {
  fetchLeaderboardByCategory,
  type LeaderboardCategory,
  type LeaderboardStatRow,
} from '../lib/appwrite'

const GAME_GROUPS = [
  {
    id: 'chess',
    label: 'Chess',
    categories: [
      { id: 'pvp', label: 'PvP' },
      { id: 'beginner', label: 'Beginner' },
      { id: 'casual', label: 'Casual' },
      { id: 'intermediate', label: 'Intermediate' },
      { id: 'advanced', label: 'Advanced' },
      { id: 'master', label: 'Master' },
    ] as { id: LeaderboardCategory; label: string }[],
  },
  {
    id: 'reversi',
    label: 'Reversi',
    categories: [
      { id: 'reversi_easy', label: 'Easy' },
      { id: 'reversi_medium', label: 'Medium' },
      { id: 'reversi_hard', label: 'Hard' },
    ] as { id: LeaderboardCategory; label: string }[],
  },
  {
    id: 'connect4',
    label: 'Connect 4',
    categories: [
      { id: 'connect4_easy', label: 'Easy' },
      { id: 'connect4_medium', label: 'Medium' },
      { id: 'connect4_hard', label: 'Hard' },
    ] as { id: LeaderboardCategory; label: string }[],
  },
  {
    id: 'checkers',
    label: 'Checkers',
    categories: [
      { id: 'checkers_easy', label: 'Easy' },
      { id: 'checkers_medium', label: 'Medium' },
      { id: 'checkers_hard', label: 'Hard' },
    ] as { id: LeaderboardCategory; label: string }[],
  },
] as const

interface LeaderboardPanelProps {
  enabled: boolean
  selectedGame?: 'chess' | 'reversi' | 'connect4' | 'checkers'
}

export function LeaderboardPanel({
  enabled,
  selectedGame,
}: LeaderboardPanelProps) {
  const initialGroup =
    GAME_GROUPS.find((g) => g.id === selectedGame) ?? GAME_GROUPS[0]
  const [gameGroup, setGameGroup] = useState<string>(initialGroup.id)
  const [category, setCategory] = useState<LeaderboardCategory>(
    initialGroup.categories[0].id,
  )
  const [sortBy, setSortBy] = useState<'wins' | 'rating'>(
    initialGroup.categories[0].id === 'pvp' ? 'rating' : 'wins',
  )
  const [rows, setRows] = useState<LeaderboardStatRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedGame || selectedGame === gameGroup) return
    const found =
      GAME_GROUPS.find((g) => g.id === selectedGame) ?? GAME_GROUPS[0]
    const firstCat = found.categories[0].id
    setGameGroup(found.id)
    setCategory(firstCat)
    setSortBy(firstCat === 'pvp' ? 'rating' : 'wins')
  }, [gameGroup, selectedGame])

  const load = useCallback(
    async (cat: LeaderboardCategory, sort: 'wins' | 'rating') => {
      if (!enabled) return
      setLoading(true)
      setError(null)
      try {
        const data = await fetchLeaderboardByCategory(cat, sort, 25)
        setRows(data)
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Could not load leaderboard.',
        )
      } finally {
        setLoading(false)
      }
    },
    [enabled],
  )

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void fetchLeaderboardByCategory(category, sortBy, 25)
      .then((data) => {
        if (!cancelled) {
          setRows(data)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Could not load leaderboard.',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [category, enabled, sortBy])

  const handleSelectCategory = (next: LeaderboardCategory) => {
    setCategory(next)
    setSortBy(next === 'pvp' ? 'rating' : 'wins')
  }

  const activeGroup =
    GAME_GROUPS.find((g) => g.id === gameGroup) ?? GAME_GROUPS[0]

  const handleSelectGameGroup = (nextGroupId: string) => {
    setGameGroup(nextGroupId)
    const found =
      GAME_GROUPS.find((g) => g.id === nextGroupId) ?? GAME_GROUPS[0]
    const firstCat = found.categories[0].id
    setCategory(firstCat)
    setSortBy(firstCat === 'pvp' ? 'rating' : 'wins')
  }

  return (
    <div className="leaderboard-box">
      <div className="leaderboard-header">
        <strong>Leaderboards</strong>
        <div className="leaderboard-tools">
          <select
            className="leaderboard-sort"
            value={gameGroup}
            onChange={(e) => handleSelectGameGroup(e.target.value)}
            aria-label="Leaderboard game"
          >
            {GAME_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
          {category === 'pvp' && (
            <select
              className="leaderboard-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'wins' | 'rating')}
              aria-label="Sort leaderboard"
            >
              <option value="rating">By Elo</option>
              <option value="wins">By W/L</option>
            </select>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void load(category, sortBy)}
            disabled={loading || !enabled}
          >
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div
        className="leaderboard-tabs"
        role="tablist"
        aria-label="Leaderboard categories"
      >
        {activeGroup.categories.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            className={`tab-pill ${category === item.id ? 'tab-pill-active' : ''}`}
            onClick={() => handleSelectCategory(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      {rows.length === 0 && !loading ? (
        <p className="find-game-note">
          No games recorded for <strong>{category}</strong> yet. Sign in and
          finish a match in Online Mode to claim #1!
        </p>
      ) : (
        <div className="table-wrapper leaderboard-table-wrap">
          <table className="move-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Player</th>
                <th scope="col">W-L-D</th>
                <th scope="col">Win %</th>
                {category === 'pvp' && <th scope="col">Elo</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={row.$id}>
                  <th scope="row">{idx + 1}</th>
                  <td>{row.displayName}</td>
                  <td>
                    {row.wins}-{row.losses}-{row.draws}
                  </td>
                  <td>{Math.round(row.winRate * 100)}%</td>
                  {category === 'pvp' && <td>{row.rating}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
