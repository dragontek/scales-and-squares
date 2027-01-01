import { useEffect, useState } from 'react'
import {
  fetchLeaderboardByCategory,
  type LeaderboardCategory,
  type LeaderboardStatRow,
} from '../lib/pocketbase'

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
      { id: 'reversi_pvp', label: 'PvP' },
      { id: 'reversi_easy', label: 'Easy' },
      { id: 'reversi_medium', label: 'Medium' },
      { id: 'reversi_hard', label: 'Hard' },
    ] as { id: LeaderboardCategory; label: string }[],
  },
  {
    id: 'connect4',
    label: 'Connect 4',
    categories: [
      { id: 'connect4_pvp', label: 'PvP' },
      { id: 'connect4_easy', label: 'Easy' },
      { id: 'connect4_medium', label: 'Medium' },
      { id: 'connect4_hard', label: 'Hard' },
    ] as { id: LeaderboardCategory; label: string }[],
  },
  {
    id: 'checkers',
    label: 'Checkers',
    categories: [
      { id: 'checkers_pvp', label: 'PvP' },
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
  selectedGame = 'chess',
}: LeaderboardPanelProps) {
  const activeGroup =
    GAME_GROUPS.find((g) => g.id === selectedGame) ?? GAME_GROUPS[0]
  const [selectedCategory, setSelectedCategory] =
    useState<LeaderboardCategory>(activeGroup.categories[0].id)
  const [sortBy, setSortBy] = useState<'wins' | 'rating'>(
    activeGroup.categories[0].id === 'pvp' ? 'rating' : 'wins',
  )
  const [rows, setRows] = useState<LeaderboardStatRow[]>([])
  const [error, setError] = useState<string | null>(null)

  const category = activeGroup.categories.some((c) => c.id === selectedCategory)
    ? selectedCategory
    : activeGroup.categories[0].id
  const isPvpCategory =
    category === 'pvp' || category.endsWith('_pvp')
  const effectiveSort: 'wins' | 'rating' = isPvpCategory ? sortBy : 'wins'

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void fetchLeaderboardByCategory(category, effectiveSort, 25)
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
  }, [category, effectiveSort, enabled])

  const handleSelectCategory = (next: LeaderboardCategory) => {
    setSelectedCategory(next)
    setSortBy(next === 'pvp' || next.endsWith('_pvp') ? 'rating' : 'wins')
  }

  return (
    <div className="leaderboard-box">
      <div className="leaderboard-header">
        <strong>{activeGroup.label} Standings</strong>
        {isPvpCategory && (
          <div className="leaderboard-tools">
            <select
              className="leaderboard-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'wins' | 'rating')}
              aria-label="Sort leaderboard"
            >
              <option value="rating">By Elo</option>
              <option value="wins">By W/L</option>
            </select>
          </div>
        )}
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

      {rows.length === 0 ? (
        <p className="find-game-note">
          No games recorded for this category yet. Finish a Ranked match to
          claim #1!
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
                {isPvpCategory && <th scope="col">Elo</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={row.id}>
                  <th scope="row">{idx + 1}</th>
                  <td>{row.displayName}</td>
                  <td>
                    {row.wins}-{row.losses}-{row.draws}
                  </td>
                  <td>{Math.round(row.winRate * 100)}%</td>
                  {isPvpCategory && <td>{row.rating}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
