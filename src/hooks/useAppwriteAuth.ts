import { useCallback, useEffect, useState } from 'react'
import {
  account,
  callChessApi,
  ID,
  isAppwriteConfigured,
  OAuthProvider,
  type ProfileRow,
} from '../lib/appwrite'

const STORAGE_NAME_KEY = 'chess-pwa-display-name'

function readSavedName(): string {
  try {
    return localStorage.getItem(STORAGE_NAME_KEY) || ''
  } catch {
    return ''
  }
}

export function useAppwriteAuth(networkOnline: boolean) {
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [displayName, setDisplayNameState] = useState<string>(readSavedName)
  const [profile, setProfile] = useState<ProfileRow | null>(null)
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

  const syncProfile = useCallback(
    async (
      currentUserId: string,
      email: string | null,
      overrideName?: string,
    ) => {
      setUserId(currentUserId)
      setUserEmail(email)

      const nameToUse = (overrideName ?? displayName).trim() || undefined
      const { profile: syncedProfile } = await callChessApi<{
        profile: ProfileRow
      }>({
        action: 'ensure-profile',
        displayName: nameToUse,
      })

      setProfile(syncedProfile)
      if (syncedProfile.displayName) {
        setDisplayName(syncedProfile.displayName)
      }
      return { userId: currentUserId, profile: syncedProfile }
    },
    [displayName, setDisplayName],
  )

  // Restore any existing email-backed Appwrite session when online
  useEffect(() => {
    if (!isAppwriteConfigured || !networkOnline) return
    let cancelled = false

    const restore = async () => {
      try {
        const existing = await account.get()
        if (cancelled) return
        // Require a real account (ignore legacy anonymous/guest sessions)
        if (!existing.email) {
          try {
            await account.deleteSession({ sessionId: 'current' })
          } catch {
            // Ignore cleanup errors
          }
          return
        }
        setUserId(existing.$id)
        setUserEmail(existing.email)
        if (existing.name && !readSavedName()) {
          setDisplayName(existing.name)
        }
        try {
          const { profile: syncedProfile } = await callChessApi<{
            profile: ProfileRow
          }>({
            action: 'ensure-profile',
            displayName: existing.name || readSavedName() || undefined,
          })
          if (!cancelled) {
            setProfile(syncedProfile)
            if (syncedProfile.displayName) {
              setDisplayName(syncedProfile.displayName)
            }
          }
        } catch {
          // Profile sync may fail transiently; session still valid
        }
      } catch {
        // Not signed in — stays in Offline Mode until user signs in
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [networkOnline, setDisplayName])

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!isAppwriteConfigured) return null
      setIsAuthenticating(true)
      setAuthError(null)
      try {
        // Clear any existing anonymous session before signing into an email account
        try {
          await account.deleteSession({ sessionId: 'current' })
        } catch {
          // No current session
        }
        await account.createEmailPasswordSession({
          email: email.trim(),
          password,
        })
        const current = await account.get()
        return await syncProfile(
          current.$id,
          current.email || null,
          current.name || undefined,
        )
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Sign-in failed.')
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [syncProfile],
  )

  const signUpWithEmail = useCallback(
    async (email: string, password: string, name: string) => {
      if (!isAppwriteConfigured) return null
      setIsAuthenticating(true)
      setAuthError(null)
      try {
        try {
          await account.deleteSession({ sessionId: 'current' })
        } catch {
          // No current session
        }
        const trimmedName = name.trim()
        await account.create({
          userId: ID.unique(),
          email: email.trim(),
          password,
          name: trimmedName || undefined,
        })
        await account.createEmailPasswordSession({
          email: email.trim(),
          password,
        })
        const current = await account.get()
        return await syncProfile(
          current.$id,
          current.email || null,
          trimmedName || undefined,
        )
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Sign-up failed.')
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [syncProfile],
  )

  const ensureSignedIn = useCallback(
    async (
      overrideName?: string,
    ): Promise<{ userId: string; profile: ProfileRow } | null> => {
      if (!isAppwriteConfigured) {
        setAuthError(
          'Appwrite backend is not configured yet. Add VITE_APPWRITE_ENDPOINT and VITE_APPWRITE_PROJECT_ID.',
        )
        return null
      }

      setIsAuthenticating(true)
      setAuthError(null)

      try {
        const current = await account.get()
        if (!current.email) {
          setAuthError('Please sign in with an account to use online features.')
          return null
        }
        return await syncProfile(current.$id, current.email, overrideName)
      } catch {
        setAuthError('Please sign in to access online rooms and leaderboards.')
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [syncProfile],
  )

  const signInWithOAuth = useCallback((provider: 'google' | 'apple') => {
    if (!isAppwriteConfigured || typeof window === 'undefined') return
    setAuthError(null)
    try {
      const successUrl = new URL(window.location.href)
      successUrl.searchParams.delete('authError')
      const failureUrl = new URL(window.location.href)
      failureUrl.searchParams.set('authError', provider)

      account.createOAuth2Session({
        provider:
          provider === 'google' ? OAuthProvider.Google : OAuthProvider.Apple,
        success: successUrl.toString(),
        failure: failureUrl.toString(),
      })
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : `Could not start ${provider} sign-in.`,
      )
    }
  }, [])

  const signOut = useCallback(async () => {
    setIsAuthenticating(true)
    setAuthError(null)
    try {
      await account.deleteSession({ sessionId: 'current' })
    } catch {
      // Already signed out
    } finally {
      setUserId(null)
      setUserEmail(null)
      setProfile(null)
      setIsAuthenticating(false)
    }
  }, [])

  return {
    userId,
    userEmail,
    isSignedIn: Boolean(userId && userEmail),
    displayName,
    setDisplayName,
    profile,
    isAuthenticating,
    authError,
    isConfigured: isAppwriteConfigured,
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuth,
    ensureSignedIn,
    signOut,
  }
}
