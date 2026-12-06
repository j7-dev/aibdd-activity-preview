// Reads the player's captions aloud. The worker turns a caption into an mp3 with edge-tts; the
// frame plays it and keeps it in IndexedDB, so a flow heard once replays without asking again.
// When the worker cannot speak, the frame's own speechSynthesis is tried (often silent on Linux).

export const VOICES = [
  { id: 'zh-TW-HsiaoChenNeural', label: '曉臻（女）' },
  { id: 'zh-TW-YunJheNeural', label: '雲哲（男）' },
  { id: 'zh-TW-HsiaoYuNeural', label: '曉雨（女）' }
] as const

/** A caption as it should sound: arrows become pauses, URL paths and HTTP verbs are not read out. */
export function spokenText(caption: string): string {
  return caption
    .replace(/\s*→\s*/g, '，')
    .replace(/\b(GET|POST|PUT|PATCH|DELETE)\b\s*/g, '')
    .replace(/(^|\s)\/[A-Za-z0-9_\-/:{}.?=&…*]*/g, ' ')
    .replace(/[「」]/g, '')
    .replace(/\s*，\s*/g, '，')
    .replace(/\s+/g, ' ')
    .trim()
}

// ─── IndexedDB cache (per plugin; cleared when the plugin is uninstalled) ───
let dbOpening: Promise<IDBDatabase | undefined> | undefined
function db(): Promise<IDBDatabase | undefined> {
  dbOpening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open('aibdd-activity-preview', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('speech')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
  return dbOpening
}
async function cacheGet(key: string): Promise<Blob | undefined> {
  const d = await db()
  if (!d) return undefined
  return new Promise((resolve) => {
    const req = d.transaction('speech').objectStore('speech').get(key)
    req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : undefined)
    req.onerror = () => resolve(undefined)
  })
}
async function cachePut(key: string, blob: Blob) {
  const d = await db()
  if (!d) return
  d.transaction('speech', 'readwrite').objectStore('speech').put(blob, key)
}

function base64ToBlob(b64: string, mime: string): Blob {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export class Speaker {
  voice: string = VOICES[0].id
  rate = 1
  /** Why the worker could not speak, once it failed; then the browser voice is tried instead. */
  workerError: string | undefined
  engine: string | undefined
  private urls = new Map<string, Promise<string | undefined>>()
  private audio = new Audio()
  private seq = 0

  /** The mp3 for a line, as a blob URL: memory, then IndexedDB, then the worker. */
  private load(text: string): Promise<string | undefined> {
    const key = `${this.voice}|${text}`
    let url = this.urls.get(key)
    if (!url) {
      url = (async () => {
        let blob = await cacheGet(key)
        if (!blob) {
          if (this.workerError) return undefined
          try {
            const r = await orca.plugin.request('speech.synthesize', { text, voice: this.voice }, { timeoutMs: 60_000 })
            this.engine = r.engine
            blob = base64ToBlob(r.audio, r.mime)
            void cachePut(key, blob)
          } catch (err) {
            const code = (err as { code?: string } | null)?.code
            this.workerError =
              code === 'unavailable' || code === 'unknown_method'
                ? '這個 plugin 的 worker 沒有啟動（需要在 Orca 核准）'
                : err instanceof Error
                  ? err.message
                  : String(err)
            return undefined
          }
        }
        return URL.createObjectURL(blob)
      })()
      // A failed load is not remembered, so a later attempt can try again.
      url.then((u) => u ?? this.urls.delete(key))
      this.urls.set(key, url)
    }
    return url
  }

  /** Starts fetching lines that will be needed soon. */
  prefetch(captions: string[]) {
    for (const c of captions) {
      const t = spokenText(c)
      if (t) void this.load(t)
    }
  }

  /**
   * Speaks a caption; resolves true when it was heard to the end, false when there was no voice
   * or it was cut off (stop, pause, next scene).
   */
  async speak(caption: string): Promise<boolean> {
    const seq = ++this.seq
    this.audio.pause()
    globalThis.speechSynthesis?.cancel()
    const text = spokenText(caption)
    if (!text) return false
    const url = await this.load(text)
    if (seq !== this.seq) return false
    if (url) {
      this.audio.src = url
      this.audio.playbackRate = this.rate
      try {
        await this.audio.play()
      } catch {
        return false
      }
      const ended = await new Promise<boolean>((resolve) => {
        this.audio.onended = () => resolve(true)
        this.audio.onpause = () => resolve(false)
        this.audio.onerror = () => resolve(false)
      })
      return ended && seq === this.seq
    }
    return this.browserSpeak(text, seq)
  }

  private browserSpeak(text: string, seq: number): Promise<boolean> {
    const synth = globalThis.speechSynthesis
    const voice = synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith('zh'))
    if (!synth || !voice) return Promise.resolve(false)
    this.engine = `瀏覽器語音 ${voice.name}`
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text)
      u.voice = voice
      u.lang = voice.lang
      u.rate = this.rate
      u.onend = () => resolve(seq === this.seq)
      u.onerror = () => resolve(false)
      synth.speak(u)
    })
  }

  stop() {
    this.seq++
    this.audio.pause()
    globalThis.speechSynthesis?.cancel()
  }

  /** Lets the worker try again (after the person changed something). */
  reset() {
    this.workerError = undefined
  }
}
