// Reads the player's captions aloud. The worker turns a caption into an mp3 with edge-tts; the
// frame plays it and keeps it in IndexedDB, so a flow heard once replays without asking again.
// When the worker cannot speak, the frame's own speechSynthesis is tried (often silent on Linux).

export const VOICES = [
  { id: 'zh-TW-HsiaoChenNeural', label: '曉臻（女）' },
  { id: 'zh-TW-YunJheNeural', label: '雲哲（男）' },
  { id: 'zh-TW-HsiaoYuNeural', label: '曉雨（女）' }
] as const

export const voiceLabel = (id: string) => VOICES.find((v) => v.id === id)?.label ?? id
const female = (id: string) => voiceLabel(id).includes('女')

/** Why a line was not heard, in terms the view can explain and offer a way out of. */
export type VoiceProblem =
  | { kind: 'fallback'; voice: string; used: string } // the chosen voice did not answer; another read it
  | { kind: 'service'; voice: string } // no voice answered at all
  | { kind: 'missing' } // edge-tts is not installed
  | { kind: 'worker' } // the plugin's worker is not running
  | { kind: 'blocked' } // the browser would not start the sound without a click
  | { kind: 'other'; detail: string }

export type VoiceAction = { action: 'female'; voice: string; label: string } | { action: 'retry' | 'resume'; label: string }

/** The notice for a problem: what happened, in plain words, and the buttons that help. */
export function describeProblem(p: VoiceProblem): { text: string; actions: VoiceAction[] } {
  switch (p.kind) {
    case 'fallback': {
      const target = female(p.used) ? p.used : (VOICES.find((v) => female(v.id))?.id ?? p.used)
      return {
        text: `微軟的「${voiceLabel(p.voice)}」語音暫時沒有回應（問題在微軟那邊，不是你的電腦），這幾句先由「${voiceLabel(p.used)}」代念。`,
        actions: [
          ...(female(p.voice) ? [] : [{ action: 'female' as const, voice: target, label: `改用${voiceLabel(target)}` }]),
          { action: 'retry', label: `再試一次${voiceLabel(p.voice)}` }
        ]
      }
    }
    case 'service':
      return {
        text: '微軟語音服務暫時連不上：可能是網路不穩，或短時間內播放太多句被暫時限制。字幕會照常播放；等一兩分鐘再按「重試」。',
        actions: [{ action: 'retry', label: '重試' }]
      }
    case 'missing':
      return {
        text: '要把字幕唸出來，需要一個叫 edge-tts 的語音小程式，這台電腦還沒有。安裝 uv（會附帶 uvx），或執行 pipx install edge-tts，裝好後按「重試」。',
        actions: [{ action: 'retry', label: '重試' }]
      }
    case 'worker':
      return {
        text: '負責產生語音的背景程式沒有啟動：請在 Orca 的 Plugins 設定裡核准這個 plugin，再按「重試」。',
        actions: [{ action: 'retry', label: '重試' }]
      }
    case 'blocked':
      return { text: '瀏覽器擋下了自動播放的聲音（沒有點擊就不讓出聲）。按下面的按鈕就能繼續。', actions: [{ action: 'resume', label: '▶ 有聲繼續' }] }
    case 'other':
      return { text: `這一句的聲音沒有產生出來（${p.detail}）。字幕照常播放，可以按「重試」。`, actions: [{ action: 'retry', label: '重試' }] }
  }
}

/** Sorts a failed worker call into a problem; by code first, then by the worker's own wording. */
export function classifyError(err: unknown): VoiceProblem {
  const code = (err as { code?: string } | null)?.code
  const message = err instanceof Error ? err.message : String(err)
  if (code === 'unknown_method') return { kind: 'worker' }
  if (code === 'not_found' || /找不到 edge-tts/.test(message)) return { kind: 'missing' }
  if (/微軟語音服務|ConnectionClosed|NoAudioReceived/.test(message)) return { kind: 'service', voice: '' }
  if (code === 'unavailable') return { kind: 'worker' }
  if (code === 'timeout' || /timeout|逾時/i.test(message)) return { kind: 'other', detail: '等太久沒有回應' }
  return { kind: 'other', detail: message.split('\n')[0].slice(0, 80) }
}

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

/** 50 ms of silence (8-bit mono WAV), to unlock the audio element during a click. */
function silence(): string {
  const n = 400
  const buf = new ArrayBuffer(44 + n)
  const v = new DataView(buf)
  const ascii = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  ascii(0, 'RIFF'); v.setUint32(4, 36 + n, true); ascii(8, 'WAVE'); ascii(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
  ascii(36, 'data'); v.setUint32(40, n, true)
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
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
  private unlocked = false

  /**
   * Call from a click or key press. The browser lets an audio element start on its own only once
   * it has played during a person's gesture; a storyboard that took a minute to write would start
   * long after the click and stay silent. Playing a moment of silence now unlocks it for later.
   */
  unlock() {
    if (this.unlocked || !this.audio.paused) return
    this.audio.src = silence()
    this.audio.play().then(
      () => (this.unlocked = true),
      () => undefined
    )
  }

  /** Told when the voice cannot play, so the view can say why (and the log has it). */
  onProblem: ((problem: VoiceProblem) => void) | undefined
  /** Fallbacks already told about, so the notice comes once and not at every line. */
  private told = new Set<string>()
  /** The next request asks the chosen voice even if the worker is resting it. */
  private force = false

  private problem(problem: VoiceProblem, detail?: unknown) {
    console.warn('aibdd-activity-preview voice:', problem, detail ?? '')
    this.onProblem?.(problem)
  }

  /** The person pressed "retry" (or picked a voice): ask again, the chosen voice included. */
  retry() {
    this.workerError = undefined
    this.told.clear()
    this.force = true
  }

  /** One worker call; a worker that is starting up or busy gets one more try. */
  private async synthesize(text: string) {
    const force = this.force
    this.force = false
    const ask = () => orca.plugin.request('speech.synthesize', { text, voice: this.voice, ...(force ? { force } : {}) }, { timeoutMs: 60_000 })
    try {
      return await ask()
    } catch (err) {
      const code = (err as { code?: string } | null)?.code
      if (code === 'not_found' || code === 'invalid_params' || code === 'unknown_method' || code === 'unavailable') throw err
      await new Promise((r) => setTimeout(r, 1200))
      return ask()
    }
  }

  /** The mp3 for a line, as a blob URL: memory, then IndexedDB, then the worker. */
  private load(text: string): Promise<string | undefined> {
    const key = `${this.voice}|${text}`
    let url = this.urls.get(key)
    if (!url) {
      let borrowed = false
      url = (async () => {
        let blob = await cacheGet(key)
        if (!blob) {
          if (this.workerError) return undefined
          try {
            const r = await this.synthesize(text)
            blob = base64ToBlob(r.audio, r.mime)
            if (!r.voice || r.voice === this.voice) {
              this.engine = r.engine
              void cachePut(key, blob)
            } else {
              // Read in another voice this time; not cached anywhere, so the chosen voice is asked
              // again next time.
              borrowed = true
              this.engine = `${r.engine}（${voiceLabel(this.voice)} 暫時沒回應，改用 ${voiceLabel(r.voice)}）`
              const told = `fallback|${this.voice}`
              if (!this.told.has(told)) {
                this.told.add(told)
                this.problem({ kind: 'fallback', voice: this.voice, used: r.voice })
              }
            }
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            const problem = classifyError(err)
            if (problem.kind === 'service') problem.voice = this.voice
            // A setup problem turns the voice off until "retry"; a refusing service, for a minute
            // (instead of piling on); anything else is tried again at the next line.
            if (problem.kind === 'missing' || problem.kind === 'worker') this.workerError = message
            if (problem.kind === 'service' && !this.workerError) {
              this.workerError = message
              setTimeout(() => (this.workerError === message ? (this.workerError = undefined) : undefined), 60_000)
            }
            if (!this.told.has(problem.kind)) {
              this.told.add(problem.kind)
              this.problem(problem, err)
            }
            return undefined
          }
        }
        return URL.createObjectURL(blob)
      })()
      // A failed load is not remembered, so a later attempt can try again.
      url.then((u) => (!u || borrowed) && this.urls.delete(key))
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
        this.unlocked = true
      } catch (err) {
        const name = (err as { name?: string } | null)?.name
        if (name !== 'AbortError') {
          this.problem(name === 'NotAllowedError' ? { kind: 'blocked' } : { kind: 'other', detail: `播放器無法播放：${String(err).slice(0, 60)}` }, err)
        }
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
