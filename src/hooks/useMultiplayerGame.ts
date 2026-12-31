import { useCallback, useEffect, useState } from 'react'
import {
  APPWRITE_DB_ID,
  appwriteClient,
  callChessApi,
  COLLECTIONS,
  databases,
  isAppwriteConfigured,
  type OnlineGameDoc,
  type QueueDoc,
} from '../lib/appwrite'

export function useMultiplayerGame(
  userId: string | null,
  onMatchFound?: (game: OnlineGameDoc) => void,
) {
  const [activeGame, setActiveGame] = useState<OnlineGameDoc | null>(null)
  const [isSearchingMatch, setIsSearchingMatch] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeGameId = activeGame?.$id ?? null

  // Subscribe to live updates on the active online game
  useEffect(() => {
    if (!isAppwriteConfigured || !activeGameId) return

    const channel = `databases.${APPWRITE_DB_ID}.collections.${COLLECTIONS.GAMES}.documents.${activeGameId}`
    const unsubscribe = appwriteClient.subscribe<OnlineGameDoc>(
      channel,
      (event) => {
        if (event.payload && event.payload.$id === activeGameId) {
          setActiveGame(event.payload)
        }
      },
    )

    return () => {
      unsubscribe()
    }
  }, [activeGameId])

  // Subscribe to matchmaking queue doc while searching for a Quick Match
  useEffect(() => {
    if (!isAppwriteConfigured || !isSearchingMatch || !userId) return

    const channel = `databases.${APPWRITE_DB_ID}.collections.${COLLECTIONS.QUEUE}.documents.${userId}`
    const unsubscribe = appwriteClient.subscribe<QueueDoc>(
      channel,
      (event) => {
        const doc = event.payload
        if (doc?.status === 'matched' && doc.gameId) {
          setIsSearchingMatch(false)
          void databases
            .getDocument<OnlineGameDoc>(
              APPWRITE_DB_ID,
              COLLECTIONS.GAMES,
              doc.gameId,
            )
            .then((game) => {
              setActiveGame(game)
              onMatchFound?.(game)
            })
            .catch((err) =>
              setError(
                err instanceof Error
                  ? err.message
                  : 'Matched game could not be loaded.',
              ),
            )
        }
      },
    )

    return () => {
      unsubscribe()
    }
  }, [isSearchingMatch, onMatchFound, userId])

  const createRoom = useCallback(
    async (displayName?: string): Promise<OnlineGameDoc | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameDoc }>({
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
    ): Promise<OnlineGameDoc | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameDoc }>({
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
    async (displayName?: string): Promise<OnlineGameDoc | null> => {
      setIsBusy(true)
      setError(null)
      try {
        const result = await callChessApi<{
          matched: boolean
          game?: OnlineGameDoc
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
    ): Promise<OnlineGameDoc | null> => {
      if (!activeGame) return null
      setIsBusy(true)
      setError(null)
      try {
        const { game } = await callChessApi<{ game: OnlineGameDoc }>({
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
      const { game } = await callChessApi<{ game: OnlineGameDoc }>({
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

  return {
    activeGame,
    myColor,
    isSearchingMatch,
    isBusy,
    error,
    createRoom,
    joinRoom,
    startQuickMatch,
    cancelQuickMatch,
    submitOnlineMove,
    resignOnlineGame,
    leaveOnlineGame,
  }
}
