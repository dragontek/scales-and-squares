import { useCallback, useState } from 'react'
import {
  account,
  callChessApi,
  isAppwriteConfigured,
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

export function useAppwriteAuth() {
  const [userId, setUserId] = useState<string | null>(null)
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
        let currentUserId: string
        try {
          const existing = await account.get()
          currentUserId = existing.$id
        } catch {
          await account.createAnonymousSession()
          const created = await account.get()
          currentUserId = created.$id
        }

        const nameToUse = (overrideName ?? displayName).trim() || undefined
        const { profile: syncedProfile } = await callChessApi<{
          profile: ProfileRow
        }>({
          action: 'ensure-profile',
          displayName: nameToUse,
        })

        setUserId(currentUserId)
        setProfile(syncedProfile)
        if (syncedProfile.displayName) {
          setDisplayName(syncedProfile.displayName)
        }

        return { userId: currentUserId, profile: syncedProfile }
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Could not connect to Appwrite.',
        )
        return null
      } finally {
        setIsAuthenticating(false)
      }
    },
    [displayName, setDisplayName],
  )

  return {
    userId,
    displayName,
    setDisplayName,
    profile,
    isAuthenticating,
    authError,
    isConfigured: isAppwriteConfigured,
    ensureSignedIn,
  }
}
