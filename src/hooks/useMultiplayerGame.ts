import { useCallback, useEffect, useState } from 'react'
import {
  APPWRITE_DB_ID,
  callChessApi,
  Channel,
  isAppwriteConfigured,
  type OnlineGameRow,
  type QueueRow,
  realtime,
  TABLES,
  tablesDB,
} from '../lib/appwrite'

export interface SpectatorInfo {
  id: string
  name: string
}

function parseSpectators(raw?: string): SpectatorInfo[] {
  try {
    const parsed = JSON.parse(raw || '[]') as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is SpectatorInfo =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SpectatorInfo).id === 'string' &&
        typeof (item as SpectatorInfo).name === 'string',
    )
  } catch {
    return []
  }
}

export function useMultiplayerGame(
  userId: string | null,
  onMatchFound?: (game: OnlineGameRow) => void,
) {
  const [activeGame, setActiveGame] = useState<OnlineGameRow | null>(null)
  const [isSearchingMatch, setIsSearchingMatch] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeGameId = activeGame?.$id ?? null

  // Subscribe to live updates on the active online game row via Appwrite TablesDB Realtime
  useEffect(() => {
    if (!isAppwriteConfigured || !activeGameId) return

    let disposed = false
    let cleanup: (() => Promise<void>) | null = null

    const channel = Channel.tablesdb(APPWRITE_DB_ID)
      .table(TABLES.GAMES)
      .row(activeGameId)

    void realtime
      .subscribe<OnlineGameRow>(channel, (event) => {
        if (!disposed && event.payload && event.payload.$id === activeGameId) {
          setActiveGame(event.payload)
        }
      })
      .then((sub) => {
        if (disposed) {
          void sub.unsubscribe()
        } else {
          cleanup = sub.unsubscribe
        }
      })

    return () => {
      disposed = true
      if (cleanup) {
        void cleanup()
      }
    }
  }, [activeGameId])

  // Subscribe to matchmaking queue row while searching for a Quick Match
  useEffect(() => {
    if (!isAppwriteConfigured || !isSearchingMatch || !userId) return

    let disposed = false
    let cleanup: (() => Promise<void>) | null = null

    const channel = Channel.tablesdb(APPWRITE_DB_ID)
      .table(TABLES.QUEUE)
      .row(userId)

    void realtime
      .subscribe<QueueRow>(channel, (event) => {
        if (disposed) return
        const row = event.payload
        if (row?.status === 'matched' && row.gameId) {
          setIsSearchingMatch(false)
          void tablesDB
            .getRow<OnlineGameRow>({
              databaseId: APPWRITE_DB_ID,
              tableId: TABLES.GAMES,
              rowId: row.gameId,
            })
            .then((game) => {
              if (!disposed) {
                setActiveGame(game)
                onMatchFound?.(game)
              }
            })
            .catch((err) => {
              if (!disposed) {
                setError(
                  err instanceof Error
                    ? err.message
                    : 'Matched game could not be loaded.',
                )
              }
            })
        }
      })
      .then((sub) => {
        if (disposed) {
          void sub.unsubscribe()
        } else {
          cleanup = sub.unsubscribe
        }
      })

    return () => {
      disposed = true
      if (cleanup) {
        void cleanup()
      }
    }
  }, [isSearchingMatch, onMatchFound, userId])

  const createRoom = useCallback(
    async (displayName?: string): Promise<OnlineGameRow | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameRow }>({
          action: 'create-room',
          displayName,
          isRated: false,
        })
        setActiveGame(game)
        return game
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create room.')
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [],
  )

  const joinRoom = useCallback(
    async (
      roomCode: string,
      displayName?: string,
    ): Promise<OnlineGameRow | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameRow }>({
          action: 'join-room',
          roomCode,
          displayName,
        })
        setActiveGame(game)
        return game
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to join room.')
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [],
  )

  const startQuickMatch = useCallback(
    async (displayName?: string): Promise<OnlineGameRow | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const result = await callChessApi<{
          matched: boolean
          game?: OnlineGameRow
        }>({
          action: 'queue-matchmake',
          displayName,
        })
        if (result.matched && result.game) {
          setIsSearchingMatch(false)
          setActiveGame(result.game)
          return result.game
        }
        setIsSearchingMatch(true)
        return null
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Matchmaking failed.')
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [],
  )

  const cancelQuickMatch = useCallback(async () => {
    setIsSearchingMatch(false)
    try {
      await callChessApi<{ cancelled: boolean }>({
        action: 'cancel-matchmake',
      })
    } catch {
      // Ignore cleanup errors
    }
  }, [])

  const submitOnlineMove = useCallback(
    async (
      from: string,
      to: string,
      promotion = 'q',
    ): Promise<OnlineGameRow | null> => {
      if (!activeGame) return null
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameRow }>({
          action: 'submit-move',
          gameId: activeGame.$id,
          from,
          to,
          promotion,
        })
        setActiveGame(game)
        return game
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Move rejected.')
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [activeGame],
  )

  const resignOnlineGame = useCallback(async () => {
    if (!activeGame) return
    setIsBusy(true)
    setError(null)
    try {
      const { game } = await callChessApi<{ game: OnlineGameRow }>({
        action: 'resign-game',
        gameId: activeGame.$id,
      })
      setActiveGame(game)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resign.')
    } finally {
      setIsBusy(false)
    }
  }, [activeGame])

  const challengeWinner = useCallback(
    async (displayName?: string): Promise<OnlineGameRow | null> => {
      if (!activeGame) return null
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameRow }>({
          action: 'challenge-winner',
          gameId: activeGame.$id,
          displayName,
        })
        setActiveGame(game)
        return game
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not start challenge match.',
        )
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [activeGame],
  )

  const leaveOnlineGame = useCallback(() => {
    setActiveGame(null)
    setError(null)
  }, [])

  const myColor: 'w' | 'b' | null =
    activeGame && userId
      ? activeGame.whiteId === userId
        ? 'w'
        : activeGame.blackId === userId
          ? 'b'
          : null
      : null

  const myRole: 'white' | 'black' | 'spectator' | null = !activeGame
    ? null
    : myColor === 'w'
      ? 'white'
      : myColor === 'b'
        ? 'black'
        : 'spectator'

  const spectators = parseSpectators(activeGame?.spectatorsJson)

  return {
    activeGame,
    myColor,
    myRole,
    spectators,
    isSearchingMatch,
    isBusy,
    error,
    createRoom,
    joinRoom,
    startQuickMatch,
    cancelQuickMatch,
    submitOnlineMove,
    resignOnlineGame,
    challengeWinner,
    leaveOnlineGame,
  }
}
