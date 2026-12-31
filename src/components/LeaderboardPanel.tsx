import { useCallback, useEffect, useState } from 'react'
import {
  fetchLeaderboardByCategory,
  type LeaderboardCategory,
  type LeaderboardStatRow,
} from '../lib/appwrite'

const CATEGORIES: { id: LeaderboardCategory; label: string }[] = [
  { id: 'pvp', label: 'PvP' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'casual', label: 'Casual' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'master', label: 'Master' },
]

interface LeaderboardPanelProps {
  enabled: boolean
}

export function LeaderboardPanel({ enabled }: LeaderboardPanelProps) {
  const [category, setCategory] = useState<LeaderboardCategory>('pvp')
  const [sortBy, setSortBy] = useState<'wins' | 'rating'>('rating')
  const [rows, setRows] = useState<LeaderboardStatRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  return (
    <div className="leaderboard-box">
      <div className="leaderboard-header">
        <strong>Leaderboards</strong>
        <div className="leaderboard-tools">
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
        {CATEGORIES.map((item) => (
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
