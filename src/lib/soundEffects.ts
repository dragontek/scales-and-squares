import { readStorage, writeStorage } from './storage'

const SFX_STORAGE_KEY = 'ss-sfx-enabled-v1'

export type SoundEffectKind =
  | 'move'
  | 'capture'
  | 'check'
  | 'drop'
  | 'flip'
  | 'gameover'

let sharedAudioCtx: AudioContext | null = null
let sfxEnabledCache: boolean | null = null
let unlockListenersAttached = false

export function isSoundEffectsEnabled(): boolean {
  if (sfxEnabledCache === null) {
    sfxEnabledCache = readStorage<boolean>(SFX_STORAGE_KEY, true)
  }
  return sfxEnabledCache
}

export function setSoundEffectsEnabled(enabled: boolean): void {
  sfxEnabledCache = enabled
  writeStorage(SFX_STORAGE_KEY, enabled)
  if (enabled) {
    unlockSoundEffects()
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!AudioCtx) return null
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx()
  }
  return sharedAudioCtx
}

/**
 * Synchronously unlock Web Audio inside a user gesture (required by iOS/iPadOS Safari).
 * Handles both 'suspended' and Safari's 'interrupted' AudioContext states.
 */
export function unlockSoundEffects(): void {
  const ctx = getOrCreateAudioContext()
  if (!ctx) return
  try {
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {})
    }
    const silentBuffer = ctx.createBuffer(1, 1, 22050)
    const src = ctx.createBufferSource()
    src.buffer = silentBuffer
    src.connect(ctx.destination)
    src.start(0)
  } catch {
    // Ignore unlock errors on restricted environments
  }
}

function ensureGlobalUnlockListeners(): void {
  if (unlockListenersAttached || typeof window === 'undefined') return
  unlockListenersAttached = true

  const handleGesture = () => {
    if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') {
      unlockSoundEffects()
    }
  }

  window.addEventListener('touchstart', handleGesture, {
    capture: true,
    passive: true,
  })
  window.addEventListener('pointerdown', handleGesture, {
    capture: true,
    passive: true,
  })
  window.addEventListener('keydown', handleGesture, {
    capture: true,
    passive: true,
  })
  document.addEventListener('visibilitychange', () => {
    if (
      document.visibilityState === 'visible' &&
      sharedAudioCtx &&
      sharedAudioCtx.state !== 'running'
    ) {
      void sharedAudioCtx.resume().catch(() => {})
    }
  })
}

ensureGlobalUnlockListeners()

function playWoodTap(
  ctx: AudioContext,
  now: number,
  freqStart: number,
  freqEnd: number,
  gainPeak: number,
  duration: number,
) {
  // Subtle wooden body resonance
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(freqStart, now)
  osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + duration + 0.01)

  // Soft filtered click transient for tactile wood attack
  const bufferSize = Math.floor(ctx.sampleRate * 0.025)
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = noiseBuffer.getChannelData(0)
  for (let i = 0; i < bufferSize; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25))
  }
  const noise = ctx.createBufferSource()
  noise.buffer = noiseBuffer

  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(freqStart * 2.8, now)
  filter.Q.setValueAtTime(1.6, now)

  const noiseGain = ctx.createGain()
  noiseGain.gain.setValueAtTime(gainPeak * 0.45, now)
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025)

  noise.connect(filter)
  filter.connect(noiseGain)
  noiseGain.connect(ctx.destination)
  noise.start(now)
}

function playTone(
  ctx: AudioContext,
  startAt: number,
  freq: number,
  gainPeak: number,
  duration: number,
) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, startAt)

  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(startAt)
  osc.stop(startAt + duration + 0.01)
}

function scheduleSound(ctx: AudioContext, kind: SoundEffectKind): void {
  const now = ctx.currentTime
  try {
    switch (kind) {
      case 'move':
        playWoodTap(ctx, now, 260, 125, 0.14, 0.055)
        break
      case 'capture':
        playWoodTap(ctx, now, 340, 110, 0.19, 0.075)
        playWoodTap(ctx, now + 0.022, 190, 95, 0.1, 0.05)
        break
      case 'flip':
        playWoodTap(ctx, now, 310, 160, 0.13, 0.05)
        playWoodTap(ctx, now + 0.032, 420, 220, 0.08, 0.045)
        break
      case 'drop':
        playWoodTap(ctx, now, 420, 175, 0.16, 0.065)
        playWoodTap(ctx, now + 0.048, 280, 150, 0.07, 0.04)
        break
      case 'check':
        playWoodTap(ctx, now, 300, 130, 0.14, 0.055)
        playTone(ctx, now + 0.025, 587.33, 0.09, 0.16)
        break
      case 'gameover':
        playTone(ctx, now, 392.0, 0.1, 0.18)
        playTone(ctx, now + 0.09, 493.88, 0.1, 0.18)
        playTone(ctx, now + 0.18, 587.33, 0.11, 0.28)
        break
    }
  } catch {
    // Never break gameplay if Web Audio throws
  }
}

export function playSoundEffect(kind: SoundEffectKind): void {
  if (!isSoundEffectsEnabled()) return
  const ctx = getOrCreateAudioContext()
  if (!ctx) return

  if (ctx.state === 'running') {
    scheduleSound(ctx, kind)
    return
  }

  // On iPadOS/iOS Safari, wait for resume() before scheduling oscillators
  void ctx
    .resume()
    .then(() => {
      if (ctx.state === 'running') {
        scheduleSound(ctx, kind)
      }
    })
    .catch(() => {})
}
