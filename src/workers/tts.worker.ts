import { KokoroTTS, type GenerateOptions } from 'kokoro-js'

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX'

type KokoroVoice = NonNullable<GenerateOptions['voice']>

type IncomingMessage =
  | { type: 'load'; dtype?: 'q4' | 'q8' }
  | { type: 'speak'; id: number; text: string; voice: KokoroVoice }

let tts: KokoroTTS | null = null

self.onmessage = async (event: MessageEvent<IncomingMessage>) => {
  const msg = event.data

  if (msg.type === 'load') {
    if (tts) {
      self.postMessage({ type: 'ready' })
      return
    }

    const dtype = msg.dtype ?? 'q8'

    try {
      self.postMessage({
        type: 'progress',
        progress: 0,
        text: `Loading Kokoro-82M (${dtype} WASM)...`,
      })

      tts = await KokoroTTS.from_pretrained(MODEL_ID, {
        dtype,
        device: 'wasm',
        progress_callback: (info) => {
          if (info.status === 'progress') {
            const pct =
              typeof info.progress === 'number' ? info.progress / 100 : 0
            self.postMessage({
              type: 'progress',
              progress: Math.max(0, Math.min(1, pct)),
              text: `Downloading ${info.file ?? 'model'} (${Math.round(pct * 100)}%)`,
            })
          } else if (info.status === 'initiate' && 'file' in info) {
            self.postMessage({
              type: 'progress',
              progress: 0,
              text: `Fetching ${info.file}...`,
            })
          }
        },
      })

      self.postMessage({ type: 'ready' })
    } catch (err) {
      self.postMessage({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to initialize Kokoro TTS.',
      })
    }
    return
  }

  if (msg.type === 'speak') {
    if (!tts) {
      self.postMessage({
        type: 'error',
        id: msg.id,
        message: 'Kokoro TTS is not loaded.',
      })
      return
    }

    try {
      const audio = await tts.generate(msg.text, {
        voice: msg.voice,
        speed: 1.0,
      })
      const blob = audio.toBlob()
      self.postMessage({ type: 'audio', id: msg.id, blob })
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: msg.id,
        message:
          err instanceof Error ? err.message : 'Failed to synthesize speech.',
      })
    }
  }
}
