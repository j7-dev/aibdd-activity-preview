// Text to speech with edge-tts (Microsoft's neural voices, free, no key): the `edge-tts` command if
// installed, else run on the fly by `uvx` or `pipx` (fetched from PyPI the first time).
// The caption text goes to Microsoft's speech service; nothing else does.
import type { OrcaWorkerApi } from 'orca/worker'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VOICES, type SpeechAnswer, type SpeechRequest } from '../editor/protocol'
import { errorText, findCli, run } from './process'

function findTts(): { cmd: string; pre: string[]; engine: string } | undefined {
  const direct = findCli('edge-tts')
  if (direct) return { cmd: direct, pre: [], engine: 'edge-tts' }
  const uvx = findCli('uvx')
  if (uvx) return { cmd: uvx, pre: ['edge-tts'], engine: 'edge-tts (uvx)' }
  const pipx = findCli('pipx')
  if (pipx) return { cmd: pipx, pre: ['run', 'edge-tts'], engine: 'edge-tts (pipx)' }
  return undefined
}

/** A voice that refused is skipped this long, so each line does not wait for it to fail. */
const VOICE_REST = 2 * 60_000
/** Read with these when the chosen voice keeps refusing: the player's voices, women's first. */
const FALLBACK_VOICES = [...VOICES].sort((a, b) => Number(b.label.includes('女')) - Number(a.label.includes('女'))).map((v) => v.id)
/** What edge-tts says when the service turned the connection away (worth another try). */
const REFUSED = /ConnectionClosed|NoAudioReceived|WSServerHandshakeError|Timeout|1006/i

async function speak({ text, voice }: { text: string; voice: string }, signal: AbortSignal): Promise<SpeechAnswer> {
  const tts = findTts()
  if (!tts) {
    throw Object.assign(new Error('找不到 edge-tts；請安裝 uv（提供 uvx）或執行 pipx install edge-tts'), { code: 'not_found' })
  }
  if (!/^[a-z]{2,3}-[A-Za-z]{2,4}-[A-Za-z]+Neural$/.test(voice)) throw Object.assign(new Error(`不認得的聲音 ${voice}`), { code: 'invalid_params' })
  const dir = await mkdtemp(join(tmpdir(), 'activity-speech-'))
  try {
    const out = join(dir, 'speech.mp3')
    // `--text=…` so a caption starting with "-" is not read as a flag.
    await run(tts.cmd, [...tts.pre, '--voice', voice, `--text=${text.slice(0, 600)}`, '--write-media', out], '', dir, signal)
    const audio = await readFile(out)
    if (!audio.length) throw new Error('edge-tts 沒有產生聲音')
    return { audio: audio.toString('base64'), mime: 'audio/mpeg', engine: tts.engine, voice }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/** The `speech.synthesize` handler, with its own queue and memory of voices that refused. */
export function createSpeech(orca: OrcaWorkerApi) {
  // One line at a time: the service turns away bursts of parallel connections.
  let queue: Promise<unknown> = Promise.resolve()
  const resting = new Map<string, number>()

  /**
   * The service now and then closes the connection before any audio (a busy voice, or too many
   * requests from one address). Wait and try again; if the voice still will not answer, read the
   * line in another voice rather than not at all (the answer says which voice it was).
   */
  const speakWithRetry = async (input: SpeechRequest, signal: AbortSignal) => {
    if (input.force) resting.delete(input.voice)
    const now = Date.now()
    const voices = [input.voice, ...FALLBACK_VOICES.filter((v) => v !== input.voice)].filter((v) => (resting.get(v) ?? 0) < now)
    let last: unknown
    for (const [n, voice] of voices.entries()) {
      for (const wait of n === 0 && voice === input.voice ? [0, 1000] : [0]) {
        if (wait) await new Promise((r) => setTimeout(r, wait))
        if (signal.aborted) throw last ?? new Error('aborted')
        // A line normally takes 1–3 s; a refusing service can hang for 12 s before it says so.
        const attempt = new AbortController()
        const timer = setTimeout(() => attempt.abort(), 10_000)
        const stop = () => attempt.abort()
        signal.addEventListener('abort', stop)
        try {
          return await speak({ text: input.text, voice }, attempt.signal)
        } catch (err) {
          last = err
          if (signal.aborted) throw err
          if (!attempt.signal.aborted && !REFUSED.test(errorText(err))) throw err
        } finally {
          clearTimeout(timer)
          signal.removeEventListener('abort', stop)
        }
        orca.log(`speech: ${voice} did not answer${wait ? ' again' : ''}`)
      }
      resting.set(voice, Date.now() + VOICE_REST)
    }
    throw Object.assign(new Error('微軟語音服務暫時不接受連線（多半是短時間內請求太多），過幾分鐘再播放就好'), { code: 'unavailable', cause: last })
  }

  return async (input: SpeechRequest, signal: AbortSignal): Promise<SpeechAnswer> => {
    const turn = queue.then(() => speakWithRetry(input, signal))
    queue = turn.catch(() => undefined)
    try {
      return await turn
    } catch (err) {
      orca.log(`speech failed (${input.text.length} chars): ${errorText(err)}`)
      throw err
    }
  }
}
