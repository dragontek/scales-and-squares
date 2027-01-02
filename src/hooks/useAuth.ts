import { useCallback, useEffect, useState } from 'react'
import {
  COLLECTIONS,
  callGameApi,
  isBackendConfigured,
  pb,
  type UserProfileRecord,
} from '../lib/pocketbase'

const STORAGE_NAME_KEY = 'chess-pwa-display-name'

export interface ExternalAuthEntry {
  id: string
  provider: string
  providerId: string
}

export interface OAuthProviderOption {
  name: string
  displayName: string
}

const DEFAULT_OAUTH_PROVIDERS: OAuthProviderOption[] = [
  { name: 'google', displayName: 'Google' },
  { name: 'apple', displayName: 'Apple' },
]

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
  const [linkedAccounts, setLinkedAccounts] = useState<ExternalAuthEntry[]>([])
  const [availableProviders, setAvailableProviders] = useState<
    OAuthProviderOption[]
  >(DEFAULT_OAUTH_PROVIDERS)
  const [isLoadingSocial, setIsLoadingSocial] = useState(false)

  const clearAuthError = useCallback(() => {
    setAuthError(null)
  }, [])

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
      if (!next) {
        setLinkedAccounts([])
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

  const refreshSocialAccounts = useCallback(async () => {
    const current = extractUserFromStore()
    if (!isBackendConfigured || !networkOnline || !current) {
      setLinkedAccounts([])
      return
    }
    setIsLoadingSocial(true)
    try {
      const [methodsResult, externalsResult] = await Promise.allSettled([
        pb.collection(COLLECTIONS.USERS).listAuthMethods(),
        pb.collection('_externalAuths').getFullList({
          filter: pb.filter('recordRef = {:id}', { id: current.id }),
        }),
      ])

      if (
        methodsResult.status === 'fulfilled' &&
        methodsResult.value.oauth2?.providers?.length
      ) {
        setAvailableProviders(
          methodsResult.value.oauth2.providers.map((p) => ({
            name: p.name,
            displayName: p.displayName || p.name,
          })),
        )
      }

      if (externalsResult.status === 'fulfilled') {
        setLinkedAccounts(
          externalsResult.value.map((rec) => ({
            id: rec.id,
            provider: String(rec.provider ?? ''),
            providerId: String(rec.providerId ?? ''),
          })),
        )
      }
    } finally {
      setIsLoadingSocial(false)
    }
  }, [networkOnline])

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
    async (provider: string) => {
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

  const updateDisplayName = useCallback(
    async (newName: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmed = newName.replace(/\s+/g, ' ').trim().slice(0, 24)
      if (!trimmed) {
        return { ok: false, error: 'Display name cannot be empty.' }
      }
      const current = extractUserFromStore()
      if (!isBackendConfigured || !current) {
        setDisplayName(trimmed)
        return { ok: true }
      }
      setIsAuthenticating(true)
      try {
        const updated = await pb
          .collection(COLLECTIONS.USERS)
          .update<UserProfileRecord>(current.id, { name: trimmed })
        setUser(updated)
        setDisplayName(updated.name || trimmed)
        // Sync updated display name across leaderboard rows (best-effort)
        void callGameApi('sync-profile-name', { displayName: trimmed }).catch(
          () => {},
        )
        return { ok: true }
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Could not update display name.',
        }
      } finally {
        setIsAuthenticating(false)
      }
    },
    [setDisplayName],
  )

  const linkOAuthProvider = useCallback(
    async (provider: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isBackendConfigured) {
        return { ok: false, error: 'Online backend is not configured.' }
      }
      setIsAuthenticating(true)
      try {
        const res = await pb
          .collection(COLLECTIONS.USERS)
          .authWithOAuth2<UserProfileRecord>({ provider })
        setUser(res.record)
        if (res.record.name) {
          setDisplayName(res.record.name)
        }
        await refreshSocialAccounts()
        return { ok: true }
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : `Could not link ${provider} account.`,
        }
      } finally {
        setIsAuthenticating(false)
      }
    },
    [refreshSocialAccounts, setDisplayName],
  )

  const unlinkOAuthProvider = useCallback(
    async (externalAuthId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isBackendConfigured) {
        return { ok: false, error: 'Online backend is not configured.' }
      }
      setIsAuthenticating(true)
      try {
        await pb.collection('_externalAuths').delete(externalAuthId)
        await refreshSocialAccounts()
        return { ok: true }
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Could not unlink social account.',
        }
      } finally {
        setIsAuthenticating(false)
      }
    },
    [refreshSocialAccounts],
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
    setLinkedAccounts([])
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
    clearAuthError,
    isConfigured: isBackendConfigured,
    linkedAccounts,
    availableProviders,
    isLoadingSocial,
    refreshSocialAccounts,
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuth,
    updateDisplayName,
    linkOAuthProvider,
    unlinkOAuthProvider,
    ensureSignedIn,
    signOut,
  }
}
