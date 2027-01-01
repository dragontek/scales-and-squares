import { useCallback, useEffect, useState } from 'react'
import {
  callGameApi,
  COLLECTIONS,
  isBackendConfigured,
  type OnlineGameRow,
  type OnlineGameType,
  pb,
  type QueueRow,
} from '../lib/pocketbase'
import { readStorage, removeStorage, writeStorage } from '../lib/storage'

const ACTIVE_GAME_STORAGE_KEY = 'ss-active-online-game-v1'
const RECENT_ROOMS_STORAGE_KEY = 'ss-recent-rooms-v1'
const MAX_RECENT_ROOMS = 12

export interface SavedOnlineGameRef {
  gameId: string
  roomCode: string | null
}

export interface RecentRoomEntry {
  gameId: string
  roomCode: string | null
  gameType: OnlineGameType
  whiteName: string
  blackName: string | null
  status: OnlineGameRow['status']
  createdByMe: boolean
  lastAccessedAt: string
}

export interface SpectatorInfo {
  id: string
  name: string
}

export function readSavedOnlineGame(): SavedOnlineGameRef | null {
  const saved = readStorage<SavedOnlineGameRef | null>(
    ACTIVE_GAME_STORAGE_KEY,
    null,
  )
  return saved?.gameId ? saved : null
}

function readRecentRooms(): RecentRoomEntry[] {
  const saved = readStorage<RecentRoomEntry[]>(RECENT_ROOMS_STORAGE_KEY, [])
  if (!Array.isArray(saved)) return []
  return saved.filter(
    (entry) =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof entry.gameId === 'string' &&
      entry.status !== 'abandoned',
  )
}

function mergeRoomEntry(
  list: RecentRoomEntry[],
  game: OnlineGameRow,
  currentUserId: string | null,
  createdByMeOverride?: boolean,
): RecentRoomEntry[] {
  if (game.status === 'abandoned') {
    return list.filter((item) => item.gameId !== game.id)
  }
  const existing = list.find((item) => item.gameId === game.id)
  const entry: RecentRoomEntry = {
    gameId: game.id,
    roomCode: game.roomCode ?? existing?.roomCode ?? null,
    gameType: (game.gameType ?? existing?.gameType ?? 'chess') as OnlineGameType,
    whiteName: game.whiteName || existing?.whiteName || 'White',
    blackName: game.blackName ?? existing?.blackName ?? null,
    status: game.status,
    createdByMe:
      createdByMeOverride ??
      existing?.createdByMe ??
      Boolean(currentUserId && game.whiteId === currentUserId),
    lastAccessedAt: game.lastMoveAt || new Date().toISOString(),
  }
  const filtered = list.filter((item) => item.gameId !== game.id)
  return [entry, ...filtered]
    .sort((a, b) => Date.parse(b.lastAccessedAt) - Date.parse(a.lastAccessedAt))
    .slice(0, MAX_RECENT_ROOMS)
}

function syncRoomUrlParam(roomCode: string | null) {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    if (roomCode) {
      url.searchParams.set('room', roomCode)
    } else {
      url.searchParams.delete('room')
    }
    window.history.replaceState({}, '', url.toString())
  } catch {
    // Ignore history API errors
  }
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
  const [recentRooms, setRecentRooms] = useState<RecentRoomEntry[]>(
    readRecentRooms,
  )
  const [isSearchingMatch, setIsSearchingMatch] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const recordRecentRoom = useCallback(
    (game: OnlineGameRow, createdByMeOverride?: boolean) => {
      setRecentRooms((prev) => {
        const next = mergeRoomEntry(prev, game, userId, createdByMeOverride)
        writeStorage(RECENT_ROOMS_STORAGE_KEY, next)
        return next
      })
    },
    [userId],
  )

  const removeRecentRoom = useCallback((gameId: string) => {
    setRecentRooms((prev) => {
      const next = prev.filter((entry) => entry.gameId !== gameId)
      writeStorage(RECENT_ROOMS_STORAGE_KEY, next)
      return next
    })
  }, [])

  // Sync rooms created or played by the signed-in user from PocketBase
  useEffect(() => {
    if (!isBackendConfigured || !userId) return
    let cancelled = false

    void pb
      .collection(COLLECTIONS.GAMES)
      .getList<OnlineGameRow>(1, 12, {
        filter: pb.filter('whiteId = {:uid} || blackId = {:uid}', {
          uid: userId,
        }),
        sort: '-lastMoveAt',
      })
      .then((res) => {
        if (cancelled || res.items.length === 0) return
        setRecentRooms((prev) => {
          let next = prev
          for (const game of res.items) {
            next = mergeRoomEntry(next, game, userId)
          }
          writeStorage(RECENT_ROOMS_STORAGE_KEY, next)
          return next
        })
      })
      .catch(() => {
        // Ignore transient offline errors; local recent rooms still show
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  const activeGameId = activeGame?.id ?? null
  const activeRoomCode = activeGame?.roomCode ?? null
  const activeGameStatus = activeGame?.status ?? null

  useEffect(() => {
    if (!activeGame) return
    recordRecentRoom(activeGame)
  }, [activeGame, recordRecentRoom])

  // Persist active online game reference so refresh drops right back in
  useEffect(() => {
    if (!activeGameId) return
    if (activeGameStatus === 'abandoned') {
      removeStorage(ACTIVE_GAME_STORAGE_KEY)
      syncRoomUrlParam(null)
      return
    }
    writeStorage<SavedOnlineGameRef>(ACTIVE_GAME_STORAGE_KEY, {
      gameId: activeGameId,
      roomCode: activeRoomCode,
    })
    if (activeRoomCode) {
      syncRoomUrlParam(activeRoomCode)
    }
  }, [activeGameId, activeGameStatus, activeRoomCode])

  // Subscribe to live updates via PocketBase Realtime SSE + mobile foreground re-sync
  useEffect(() => {
    if (!isBackendConfigured || !activeGameId) return

    let disposed = false
    let unsubscribe: (() => Promise<void>) | null = null

    void pb
      .collection(COLLECTIONS.GAMES)
      .subscribe<OnlineGameRow>(activeGameId, (event) => {
        if (!disposed && event.record && event.record.id === activeGameId) {
          setActiveGame(event.record)
        }
      })
      .then((unsub) => {
        if (disposed) {
          void unsub()
        } else {
          unsubscribe = unsub
        }
      })
      .catch(() => {})

    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible' || disposed) return
      void pb
        .collection(COLLECTIONS.GAMES)
        .getOne<OnlineGameRow>(activeGameId)
        .then((latest) => {
          if (!disposed) setActiveGame(latest)
        })
        .catch(() => {})
    }

    document.addEventListener('visibilitychange', refreshOnResume)

    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', refreshOnResume)
      if (unsubscribe) {
        void unsubscribe()
      }
    }
  }, [activeGameId])

  // Subscribe to matchmaking queue while searching for a Quick Match
  useEffect(() => {
    if (!isBackendConfigured || !isSearchingMatch || !userId) return

    let disposed = false
    let unsubscribe: (() => Promise<void>) | null = null

    void pb
      .collection(COLLECTIONS.QUEUE)
      .subscribe<QueueRow>('*', (event) => {
        if (disposed) return
        const row = event.record
        if (row?.userId === userId && row.status === 'matched' && row.gameId) {
          setIsSearchingMatch(false)
          void pb
            .collection(COLLECTIONS.GAMES)
            .getOne<OnlineGameRow>(row.gameId)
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
      .then((unsub) => {
        if (disposed) {
          void unsub()
        } else {
          unsubscribe = unsub
        }
      })
      .catch(() => {})

    return () => {
      disposed = true
      if (unsubscribe) {
        void unsubscribe()
      }
    }
  }, [isSearchingMatch, onMatchFound, userId])

  const createRoom = useCallback(
    async (
      displayName?: string,
      gameType: OnlineGameType = 'chess',
    ): Promise<OnlineGameRow | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callGameApi<{ game: OnlineGameRow }>(
          'create-room',
          {
            displayName,
            gameType,
            isRated: false,
          },
        )
        setActiveGame(game)
        recordRecentRoom(game, true)
        return game
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create room.')
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [recordRecentRoom],
  )

  const joinRoom = useCallback(
    async (
      roomCode: string,
      displayName?: string,
    ): Promise<OnlineGameRow | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callGameApi<{ game: OnlineGameRow }>(
          'join-room',
          {
            roomCode,
            displayName,
          },
        )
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
    async (
      displayName?: string,
      gameType: OnlineGameType = 'chess',
    ): Promise<OnlineGameRow | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const result = await callGameApi<{
          matched: boolean
          game?: OnlineGameRow
        }>('queue-matchmake', {
          displayName,
          gameType,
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
      await callGameApi<{ cancelled: boolean }>('cancel-matchmake')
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
        const { game } = await callGameApi<{ game: OnlineGameRow }>(
          'submit-move',
          {
            gameId: activeGame.id,
            from,
            to,
            promotion,
          },
        )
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

  const submitTabletopMove = useCallback(
    async (
      movePayload: Record<string, unknown>,
    ): Promise<OnlineGameRow | null> => {
      if (!activeGame) return null
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callGameApi<{ game: OnlineGameRow }>(
          'submit-move',
          {
            gameId: activeGame.id,
            ...movePayload,
          },
        )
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
      const { game } = await callGameApi<{ game: OnlineGameRow }>(
        'resign-game',
        {
          gameId: activeGame.id,
        },
      )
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
        const { game } = await callGameApi<{ game: OnlineGameRow }>(
          'challenge-winner',
          {
            gameId: activeGame.id,
            displayName,
          },
        )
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

  const restoreGame = useCallback(
    async (gameId: string): Promise<OnlineGameRow | null> => {
      if (!isBackendConfigured || !gameId) return null
      setIsBusy(true)
      setError(null)
      try {
        const game = await pb
          .collection(COLLECTIONS.GAMES)
          .getOne<OnlineGameRow>(gameId)
        if (game.status === 'abandoned') {
          removeStorage(ACTIVE_GAME_STORAGE_KEY)
          syncRoomUrlParam(null)
          return null
        }
        setActiveGame(game)
        return game
      } catch {
        removeStorage(ACTIVE_GAME_STORAGE_KEY)
        syncRoomUrlParam(null)
        return null
      } finally {
        setIsBusy(false)
      }
    },
    [],
  )

  const reopenRoom = useCallback(
    async (
      entry: RecentRoomEntry,
      displayName?: string,
    ): Promise<OnlineGameRow | null> => {
      const restored = await restoreGame(entry.gameId)
      if (restored) return restored
      if (entry.roomCode) {
        return await joinRoom(entry.roomCode, displayName)
      }
      removeRecentRoom(entry.gameId)
      setError('That room is no longer available.')
      return null
    },
    [joinRoom, removeRecentRoom, restoreGame],
  )

  const leaveOnlineGame = useCallback(() => {
    removeStorage(ACTIVE_GAME_STORAGE_KEY)
    syncRoomUrlParam(null)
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
    recentRooms,
    myColor,
    myRole,
    spectators,
    isSearchingMatch,
    isBusy,
    error,
    createRoom,
    joinRoom,
    reopenRoom,
    removeRecentRoom,
    startQuickMatch,
    cancelQuickMatch,
    submitOnlineMove,
    submitTabletopMove,
    resignOnlineGame,
    challengeWinner,
    restoreGame,
    leaveOnlineGame,
  }
}
