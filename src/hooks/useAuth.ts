import { useCallback, useEffect, useState } from 'react'
import {
  COLLECTIONS,
  isBackendConfigured,
  pb,
  type UserProfileRecord,
} from '../lib/pocketbase'

const STORAGE_NAME_KEY = 'chess-pwa-display-name'

function readSavedName(): string {
  try {
    return localStorage.getItem(STORAGE_NAME_KEY) || ''
  } catch {
    return ''
  }
}

function extractUserFromStore(): UserProfileRecord | null {
  if (!pb.authStore.isValid || !pb.authStore.record) return null
  return pb.authStore.record as UserProfileRecord
}

export function useAuth(networkOnline: boolean) {
  const initialRecord = extractUserFromStore()
  const [user, setUser] = useState<UserProfileRecord | null>(initialRecord)
  const [displayName, setDisplayNameState] = useState<string>(
    () => initialRecord?.name || readSavedName(),
  )
  const [isAuthenticating, setIsAuthenticating] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  const setDisplayName = useCallback((name: string) => {
    setDisplayNameState(name)
    try {
      localStorage.setItem(STORAGE_NAME_KEY, name)
    } catch {
      // Ignore storage quota errors
    }
  }, [])

  // Subscribe to PocketBase authStore changes
  useEffect(() => {
    return pb.authStore.onChange(() => {
      const next = extractUserFromStore()
      setUser(next)
      if (next?.name) {
        setDisplayName(next.name)
      }
    })
  }, [setDisplayName])

  // Refresh existing PocketBase JWT session when online
  useEffect(() => {
    if (!isBackendConfigured || !networkOnline || !pb.authStore.isValid) return
    let cancelled = false

    void pb
      .collection(COLLECTIONS.USERS)
      .authRefresh<UserProfileRecord>()
      .then((res) => {
        if (cancelled) return
        setUser(res.record)
        if (res.record.name) {
          setDisplayName(res.record.name)
        }
      })
      .catch(() => {
        if (!cancelled) {
          pb.authStore.clear()
          setUser(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [networkOnline, setDisplayName])

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!isBackendConfigured) return null
      setIsAuthenticating(true)
      setAuthError(null)
      try {
        const res = await pb
          .collection(COLLECTIONS.USERS)
          .authWithPassword<UserProfileRecord>(email.trim(), password)
        setUser(res.record)
        if (res.record.name) {
          setDisplayName(res.record.name)
        }
        return { userId: res.record.id, profile: res.record }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Sign-in failed.')
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [setDisplayName],
  )

  const signUpWithEmail = useCallback(
    async (email: string, password: string, name: string) => {
      if (!isBackendConfigured) return null
      setIsAuthenticating(true)
      setAuthError(null)
      try {
        const trimmedName = name.trim() || email.split('@')[0] || 'Player'
        await pb.collection(COLLECTIONS.USERS).create({
          email: email.trim(),
          password,
          passwordConfirm: password,
          name: trimmedName,
          rating: 1200,
          wins: 0,
          losses: 0,
          draws: 0,
          gamesPlayed: 0,
        })
        const res = await pb
          .collection(COLLECTIONS.USERS)
          .authWithPassword<UserProfileRecord>(email.trim(), password)
        setUser(res.record)
        setDisplayName(res.record.name || trimmedName)
        return { userId: res.record.id, profile: res.record }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Sign-up failed.')
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [setDisplayName],
  )

  const signInWithOAuth = useCallback(
    async (provider: 'google' | 'apple') => {
      if (!isBackendConfigured) return null
      setIsAuthenticating(true)
      setAuthError(null)
      try {
        const res = await pb
          .collection(COLLECTIONS.USERS)
          .authWithOAuth2<UserProfileRecord>({ provider })
        setUser(res.record)
        if (res.record.name) {
          setDisplayName(res.record.name)
        }
        return { userId: res.record.id, profile: res.record }
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : `Could not sign in with ${provider}.`,
        )
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [setDisplayName],
  )

  const ensureSignedIn = useCallback(async () => {
    const current = extractUserFromStore()
    if (!current) {
      setAuthError('Please sign in to access online rooms and leaderboards.')
      return null
    }
    return {
      userId: current.id,
      profile: {
        ...current,
        displayName: current.name || displayName || 'Player',
      },
    }
  }, [displayName])

  const signOut = useCallback(async () => {
    pb.authStore.clear()
    setUser(null)
    setAuthError(null)
  }, [])

  return {
    userId: user?.id ?? null,
    userEmail: user?.email ?? null,
    isSignedIn: Boolean(user?.id),
    displayName,
    setDisplayName,
    profile: user,
    isAuthenticating,
    authError,
    isConfigured: isBackendConfigured,
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuth,
    ensureSignedIn,
    signOut,
  }
}
