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
  clientId?: string
}

export type CloudSessionsMap = Partial<Record<CloudGameKey, CloudSessionEntry>>

const LOCAL_STORAGE_KEYS: Record<CloudGameKey, string> = {
  chess: 'ss-chess-ai-v1',
  reversi: 'ss-reversi-state-v1',
  connect4: 'ss-connect4-state-v1',
  checkers: 'ss-checkers-state-v1',
}

const CLOUD_UPDATE_EVENT = 'ss-cloud-session-update'

const CLIENT_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`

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

function mergeCloudMapIntoLocal(
  cloudMap: CloudSessionsMap,
  ignoreOwnClient = false,
): CloudGameKey[] {
  cachedCloudMap = cloudMap
  const updatedGames: CloudGameKey[] = []
  const games: CloudGameKey[] = ['chess', 'reversi', 'connect4', 'checkers']

  for (const game of games) {
    const entry = cloudMap[game]
    if (!entry || typeof entry.updatedAt !== 'number') continue
    if (ignoreOwnClient && entry.clientId === CLIENT_ID) continue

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

  if (updatedGames.length > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ games: CloudGameKey[] }>(CLOUD_UPDATE_EVENT, {
        detail: { games: updatedGames },
      }),
    )
  }

  return updatedGames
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
 * PocketBase profile so other devices update in real time when online.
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
    clientId: CLIENT_ID,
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
  }, 450)
}

/**
 * Pull saved solo sessions from the signed-in user's PocketBase profile and merge
 * any newer sessions into localStorage.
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
    return mergeCloudMapIntoLocal(cloudMap, false)
  } catch {
    return []
  }
}

/**
 * Subscribe to PocketBase Realtime SSE updates on the signed-in user's record
 * so solo boards update automatically in real time across devices.
 */
export function subscribeCloudSessions(
  userId: string,
  onUpdate: (games: CloudGameKey[]) => void,
): () => void {
  if (!isBackendConfigured || !userId) return () => {}

  let active = true
  let unsubscribeFn: (() => Promise<void>) | null = null

  void pb
    .collection(COLLECTIONS.USERS)
    .subscribe<UserProfileRecord>(userId, (ev) => {
      if (!active || !ev.record) return
      const cloudMap = parseCloudMap(ev.record.savedSessionsJson)
      const updated = mergeCloudMapIntoLocal(cloudMap, true)
      if (updated.length > 0) {
        onUpdate(updated)
      }
    })
    .then((unsub) => {
      if (!active) {
        void unsub()
      } else {
        unsubscribeFn = unsub
      }
    })
    .catch(() => {
      // Realtime SSE optional; visibilitychange pull still works
    })

  return () => {
    active = false
    if (unsubscribeFn) {
      void unsubscribeFn().catch(() => {})
      unsubscribeFn = null
    }
  }
}

/**
 * Listen for remote cloud session updates for a specific game so active boards
 * can hydrate immediately without remounting.
 */
export function onCloudSessionUpdate(
  game: CloudGameKey,
  handler: () => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<{ games: CloudGameKey[] }>).detail
    if (detail?.games?.includes(game)) {
      handler()
    }
  }
  window.addEventListener(CLOUD_UPDATE_EVENT, listener)
  return () => {
    window.removeEventListener(CLOUD_UPDATE_EVENT, listener)
  }
}
