// Writes the player's plain-language narration with the LLM CLI the person already uses, on their
// own subscription: `claude -p` (Claude Code) or `codex exec` (Codex). One short call per flow,
// with no tools, no project files, no settings, hooks or MCP servers loaded; the answer is kept in
// the plugin's storage, so playing the same flow again costs nothing.
import type { OrcaWorkerApi } from 'orca/worker'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { NARRATION_SYSTEM, parseNarration, storageKey, type NarrationAgent, type NarrationRecord } from '../editor/narrate'
import { parseStoryAnswer, STORY_SYSTEM, storyStorageKey, type StoryRecord } from '../editor/story'

const CLAUDE_MODEL = 'haiku'
/** The storyboard needs judgement (metaphors, picking branches): a stronger model, still one call. */
const CLAUDE_STORY_MODEL = 'sonnet'

/** PATH as a GUI-launched Orca may not have it: where these CLIs usually install. */
function searchPath(): string[] {
  const home = homedir()
  const extra = [
    join(home, '.local', 'bin'),
    join(home, '.npm-global', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, '.volta', 'bin'),
    join(home, '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin'
  ]
  return [...new Set([...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...extra])]
}

function findCli(name: string): string | undefined {
  const names = process.platform === 'win32' ? [`${name}.cmd`, `${name}.exe`, name] : [name]
  for (const dir of searchPath()) {
    for (const n of names) {
      const full = join(dir, n)
      if (existsSync(full)) return full
    }
  }
  return undefined
}

interface Run {
  stdout: string
  stderr: string
}

function run(cmd: string, args: string[], stdin: string, cwd: string, signal: AbortSignal): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: { ...process.env, PATH: searchPath().join(delimiter) },
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32'
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d.toString()))
    child.stderr.on('data', (d) => (stderr += d.toString()))
    const abort = () => child.kill()
    signal.addEventListener('abort', abort, { once: true })
    child.on('error', reject)
    child.on('close', (code) => {
      signal.removeEventListener('abort', abort)
      if (signal.aborted) reject(Object.assign(new Error('已取消'), { code: 'timeout' }))
      else if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(`${cmd.split(/[\\/]/).pop()} 結束代碼 ${code}：${(stderr || stdout).trim().slice(-400)}`))
    })
    child.stdin.end(stdin)
  })
}

/** One answer, nothing loaded: no tools, no settings (so no hooks or plugins), no MCP servers. */
const claudeArgs = (system: string, model: string) => [
  '-p',
  '--model', model,
  '--tools', '',
  '--setting-sources', '',
  '--strict-mcp-config',
  '--no-session-persistence',
  '--system-prompt', system,
  '--output-format', 'json'
]

const codexArgs = (effort: string, answerFile: string) =>
  ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-c', `model_reasoning_effort="${effort}"`, '-o', answerFile, '-']

/** Codex prints "tokens used" and the count (on the same line or the next) when it finishes. */
function codexTokens(output: string): number | undefined {
  const used = /tokens used\D{0,4}([\d,]+)/i.exec(output)
  return used ? Number(used[1].replace(/,/g, '')) || undefined : undefined
}

async function askClaude(cli: string, prompt: string, cwd: string, signal: AbortSignal, system = NARRATION_SYSTEM, model = CLAUDE_MODEL) {
  const { stdout } = await run(cli, claudeArgs(system, model), prompt, cwd, signal)
  return claudeAnswer(stdout, model)
}

function claudeAnswer(stdout: string, model: string) {
  const out = JSON.parse(stdout) as { result?: string; is_error?: boolean; usage?: Record<string, number> }
  if (out.is_error || typeof out.result !== 'string') throw new Error(`Claude 回覆錯誤：${String(out.result ?? stdout).slice(0, 300)}`)
  const u = out.usage ?? {}
  const tokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0)
  return { answer: out.result, model: `claude ${model}`, tokens: tokens || undefined }
}

async function askCodex(cli: string, prompt: string, cwd: string, signal: AbortSignal, system = NARRATION_SYSTEM, effort = 'low') {
  const last = join(cwd, 'answer.txt')
  const { stdout, stderr } = await run(cli, codexArgs(effort, last), `${system}\n\n${prompt}`, cwd, signal)
  return { answer: await readFile(last, 'utf8'), model: 'codex', tokens: codexTokens(`${stderr}\n${stdout}`) }
}

/** The agent to use: the one asked for, else one running in Orca now, else whichever is installed. */
async function pickAgent(orca: OrcaWorkerApi, wanted: NarrationAgent | undefined): Promise<{ agent: NarrationAgent; cli: string }> {
  const order: NarrationAgent[] = []
  if (wanted) order.push(wanted)
  else {
    try {
      const { agents } = await orca.host.call('agents.list', {})
      for (const a of agents) {
        const name = (a.agent ?? '').toLowerCase()
        if (name.includes('codex')) order.push('codex')
        else if (name.includes('claude')) order.push('claude')
      }
    } catch (err) {
      orca.log(`agents.list unavailable: ${err instanceof Error ? err.message : String(err)}`)
    }
    order.push('claude', 'codex')
  }
  for (const agent of order) {
    const cli = findCli(agent)
    if (cli) return { agent, cli }
  }
  throw Object.assign(new Error(wanted ? `找不到 ${wanted} CLI` : '找不到 claude 或 codex CLI；請先安裝並登入其中一個'), { code: 'not_found' })
}

/**
 * Text to speech with edge-tts (Microsoft's neural voices, free, no key): the `edge-tts` command if
 * installed, else run on the fly by `uvx` or `pipx` (fetched from PyPI the first time).
 * The caption text goes to Microsoft's speech service; nothing else does.
 */
function findTts(): { cmd: string; pre: string[]; engine: string } | undefined {
  const direct = findCli('edge-tts')
  if (direct) return { cmd: direct, pre: [], engine: 'edge-tts' }
  const uvx = findCli('uvx')
  if (uvx) return { cmd: uvx, pre: ['edge-tts'], engine: 'edge-tts (uvx)' }
  const pipx = findCli('pipx')
  if (pipx) return { cmd: pipx, pre: ['run', 'edge-tts'], engine: 'edge-tts (pipx)' }
  return undefined
}

const STORY_LIMIT = 8 * 60_000

/** Read with these when the chosen voice keeps refusing (same list as the editor's voices). */
const VOICE_REST = 2 * 60_000
const FALLBACK_VOICES = ['zh-TW-HsiaoChenNeural', 'zh-TW-HsiaoYuNeural', 'zh-TW-YunJheNeural']

function alive(pid: number | undefined): boolean {
  if (!pid) return false
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

/**
 * A storyboard takes longer than a panel request may wait, and Orca may stop an idle worker in the
 * middle (taking its child processes with it). So the CLI runs detached, in a folder of its own,
 * writing its answer and exit code to files; each call looks at that folder: done → save and answer
 * `done`; still running → `running`; nothing there (or a dead run) → start it.
 */
async function storyJob(orca: OrcaWorkerApi, input: { key: string; prompt: string; ids: string[]; fresh?: boolean }): Promise<{ status: 'running' | 'done' }> {
  if (!/^[0-9a-f]{8,64}$/.test(input.key)) throw Object.assign(new Error('bad key'), { code: 'invalid_params' })
  const dir = join(tmpdir(), 'aibdd-activity-preview-story', input.key)
  const file = (name: string) => join(dir, name)
  const read = (name: string) => readFile(file(name), 'utf8').catch(() => '')
  if (input.fresh) {
    await orca.storage.delete(storyStorageKey(input.key))
    await rm(dir, { recursive: true, force: true })
  } else if (await orca.storage.get(storyStorageKey(input.key))) {
    return { status: 'done' }
  }
  const job = await read('job.json')
  if (job) {
    const meta = JSON.parse(job) as { agent: NarrationAgent; pid?: number; started: number }
    if (existsSync(file('exit.txt'))) {
      try {
        const code = (await read('exit.txt')).trim()
        const stderr = await read('err.txt')
        if (code !== '0') throw new Error(`${meta.agent} 結束代碼 ${code}：${(stderr || (await read('out.txt'))).trim().slice(-400)}`)
        const reply =
          meta.agent === 'claude'
            ? claudeAnswer(await read('out.txt'), CLAUDE_STORY_MODEL)
            : { answer: await read('answer.txt'), model: 'codex', tokens: codexTokens(`${stderr}\n${await read('out.txt')}`) }
        const { story, dropped } = parseStoryAnswer(reply.answer, input.ids)
        orca.log(`story ${input.key}: done (${story.scenes.length} scenes${dropped ? `, dropped ${dropped} pieces outside the format` : ''})`)
        const record: StoryRecord = { story, agent: meta.agent, model: reply.model, ...(reply.tokens ? { tokens: reply.tokens } : {}), at: Date.now() }
        await orca.storage.set(storyStorageKey(input.key), record as unknown as Parameters<typeof orca.storage.set>[1])
        return { status: 'done' }
      } catch (err) {
        orca.log(`story ${input.key} failed: ${err instanceof Error ? err.message : String(err)}`)
        throw err
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => {})
      }
    }
    if (alive(meta.pid) && Date.now() - meta.started < STORY_LIMIT) return { status: 'running' }
    await rm(dir, { recursive: true, force: true })
  }
  const { agent, cli } = await pickAgent(orca, undefined)
  await mkdir(dir, { recursive: true })
  await writeFile(file('prompt.txt'), agent === 'claude' ? input.prompt : `${STORY_SYSTEM}\n\n${input.prompt}`)
  const args = agent === 'claude' ? claudeArgs(STORY_SYSTEM, CLAUDE_STORY_MODEL) : codexArgs('medium', file('answer.txt'))
  orca.log(`story ${input.key}: ${agent} (${input.prompt.length} chars)`)
  if (process.platform === 'win32') {
    // No detached shell here: run it inside this request and hope it finishes in time.
    const abort = new AbortController()
    const reply =
      agent === 'claude'
        ? await askClaude(cli, input.prompt, dir, abort.signal, STORY_SYSTEM, CLAUDE_STORY_MODEL)
        : await askCodex(cli, input.prompt, dir, abort.signal, STORY_SYSTEM, 'medium')
    const { story } = parseStoryAnswer(reply.answer, input.ids)
    const record: StoryRecord = { story, agent, model: reply.model, ...(reply.tokens ? { tokens: reply.tokens } : {}), at: Date.now() }
    await orca.storage.set(storyStorageKey(input.key), record as unknown as Parameters<typeof orca.storage.set>[1])
    await rm(dir, { recursive: true, force: true }).catch(() => {})
    return { status: 'done' }
  }
  const child = spawn('/bin/sh', ['-c', '"$0" "$@" < prompt.txt > out.txt 2> err.txt; echo $? > exit.txt', cli, ...args], {
    cwd: dir,
    env: { ...process.env, PATH: searchPath().join(delimiter) },
    stdio: 'ignore',
    detached: true
  })
  child.unref()
  await writeFile(file('job.json'), JSON.stringify({ agent, pid: child.pid, started: Date.now() }))
  return { status: 'running' }
}

export default function activate(orca: OrcaWorkerApi) {
  orca.panels.handle('story.generate', (input) => storyJob(orca, input))

  orca.panels.handle('speech.synthesize', async (input, context) => {
    try {
      return await speakInTurn(input, context.signal)
    } catch (err) {
      orca.log(`speech failed (${input.text.length} chars): ${err instanceof Error ? err.message : String(err)}`)
      throw err
    }
  })

  // One line at a time: the service turns away bursts of parallel connections.
  let queue: Promise<unknown> = Promise.resolve()
  const resting = new Map<string, number>()
  const speakInTurn = (input: { text: string; voice: string; force?: boolean }, signal: AbortSignal) => {
    const turn = queue.then(() => speakWithRetry(input, signal))
    queue = turn.catch(() => undefined)
    return turn
  }

  /**
   * The service now and then closes the connection before any audio (a busy voice, or too many
   * requests from one address). Wait and try again; if the voice still will not answer, read the
   * line in another voice rather than not at all (the answer says which voice it was).
   */
  const speakWithRetry = async (input: { text: string; voice: string; force?: boolean }, signal: AbortSignal) => {
    if (input.force) resting.delete(input.voice)
    // A voice that just refused is skipped for a while, so each line does not wait for it to fail.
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
          const message = err instanceof Error ? err.message : String(err)
          if (signal.aborted) throw err
          if (!attempt.signal.aborted && !/ConnectionClosed|NoAudioReceived|WSServerHandshakeError|Timeout|1006/i.test(message)) throw err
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

  const speak = async ({ text, voice }: { text: string; voice: string }, signal: AbortSignal) => {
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

  orca.panels.handle('narration.generate', async (input, { signal }) => {
    const { agent, cli } = await pickAgent(orca, input.agent)
    // An empty folder, so the CLI picks up no project instructions (CLAUDE.md, AGENTS.md).
    const cwd = await mkdtemp(join(tmpdir(), 'activity-narration-'))
    try {
      orca.log(`narration ${input.key}: ${agent} (${input.prompt.length} chars)`)
      const reply = agent === 'claude' ? await askClaude(cli, input.prompt, cwd, signal) : await askCodex(cli, input.prompt, cwd, signal)
      const record: NarrationRecord = {
        lines: parseNarration(reply.answer, input.ids),
        agent,
        model: reply.model,
        ...(reply.tokens ? { tokens: reply.tokens } : {}),
        at: Date.now()
      }
      await orca.storage.set(storageKey(input.key), record as unknown as Parameters<typeof orca.storage.set>[1])
      return record
    } finally {
      await rm(cwd, { recursive: true, force: true }).catch(() => {})
    }
  })
}
