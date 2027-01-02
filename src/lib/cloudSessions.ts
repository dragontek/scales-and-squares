import {
  COLLECTIONS,
  isBackendConfigured,
  pb,
  type UserProfileRecord,
} from './pocketbase'
import { readStorage, removeStorage, writeStorage } from './storage'

export type CloudGameKey = 'chess' | 'reversi' | 'connect4' | 'checkers'

export interface CloudSessionEntry<T = Record<string, unknown>> {
  data: T | null
  updatedAt: number
}

export type CloudSessionsMap = Partial<Record<CloudGameKey, CloudSessionEntry>>

const LOCAL_STORAGE_KEYS: Record<CloudGameKey, string> = {
  chess: 'ss-chess-ai-v1',
  reversi: 'ss-reversi-state-v1',
  connect4: 'ss-connect4-state-v1',
  checkers: 'ss-checkers-state-v1',
}

let cachedCloudMap: CloudSessionsMap = {}
let flushTimer: number | null = null
let pendingPatch: CloudSessionsMap = {}

function parseCloudMap(raw: string | undefined): CloudSessionsMap {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as CloudSessionsMap
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

async function flushPendingCloudSessions(): Promise<void> {
  if (
    !isBackendConfigured ||
    !pb.authStore.isValid ||
    !pb.authStore.record?.id ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return
  }

  const patch = pendingPatch
  pendingPatch = {}
  const keys = Object.keys(patch) as CloudGameKey[]
  if (keys.length === 0) return

  const merged: CloudSessionsMap = {
    ...cachedCloudMap,
    ...patch,
  }
  cachedCloudMap = merged

  try {
    const updated = await pb
      .collection(COLLECTIONS.USERS)
      .update<UserProfileRecord>(pb.authStore.record.id, {
        savedSessionsJson: JSON.stringify(merged),
      })
    if (updated?.savedSessionsJson) {
      cachedCloudMap = parseCloudMap(updated.savedSessionsJson)
    }
  } catch {
    // Ignore transient network errors; localStorage remains authoritative offline
  }
}

/**
 * Save (or clear with `data = null`) an in-progress solo game to the signed-in user's
 * PocketBase profile so they can resume on another device when online.
 */
export function syncSessionToCloud(
  game: CloudGameKey,
  data: Record<string, unknown> | null,
  immediate = false,
): void {
  if (
    !isBackendConfigured ||
    !pb.authStore.isValid ||
    !pb.authStore.record?.id ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return
  }

  pendingPatch[game] = {
    data,
    updatedAt: Date.now(),
  }

  if (flushTimer !== null) {
    window.clearTimeout(flushTimer)
    flushTimer = null
  }

  if (immediate) {
    void flushPendingCloudSessions()
    return
  }

  flushTimer = window.setTimeout(() => {
    flushTimer = null
    void flushPendingCloudSessions()
  }, 650)
}

/**
 * Pull saved solo sessions from the signed-in user's PocketBase profile and merge
 * any newer sessions into localStorage. Returns which game keys were updated locally.
 */
export async function pullCloudSessionsIntoLocal(): Promise<CloudGameKey[]> {
  if (
    !isBackendConfigured ||
    !pb.authStore.isValid ||
    !pb.authStore.record?.id ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return []
  }

  try {
    const record = await pb
      .collection(COLLECTIONS.USERS)
      .getOne<UserProfileRecord>(pb.authStore.record.id)
    const cloudMap = parseCloudMap(record.savedSessionsJson)
    cachedCloudMap = cloudMap

    const updatedGames: CloudGameKey[] = []
    const games: CloudGameKey[] = ['chess', 'reversi', 'connect4', 'checkers']

    for (const game of games) {
      const entry = cloudMap[game]
      if (!entry || typeof entry.updatedAt !== 'number') continue

      const storageKey = LOCAL_STORAGE_KEYS[game]
      const local = readStorage<{ updatedAt?: number } | null>(storageKey, null)
      const localUpdatedAt =
        typeof local?.updatedAt === 'number' ? local.updatedAt : 0

      if (entry.updatedAt <= localUpdatedAt) continue

      if (entry.data === null) {
        removeStorage(storageKey)
      } else {
        writeStorage(storageKey, {
          ...entry.data,
          updatedAt: entry.updatedAt,
        })
      }
      updatedGames.push(game)
    }

    return updatedGames
  } catch {
    return []
  }
}
