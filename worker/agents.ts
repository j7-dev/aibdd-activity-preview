// The LLM CLIs the person already uses, on their own subscription: `claude -p` (Claude Code) or
// `codex exec` (Codex). Each is an AgentRunner, so the job code never asks which one it has; adding
// another CLI means adding one runner here.
import type { OrcaWorkerApi } from 'orca/worker'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AgentRecord, NarrationAgent } from '../editor/protocol'
import { errorText, findCli, run, type Output } from './process'

/** `fast`: one short narration call. `smart`: the storyboard, which needs judgement. */
export type Tier = 'fast' | 'smart'

export interface Reply {
  answer: string
  model: string
  tokens?: number
}

export interface AgentRunner {
  /** Arguments for one answer, nothing loaded; the prompt goes on stdin. `dir` is the CLI's own folder. */
  args(system: string, tier: Tier, dir: string): string[]
  stdin(system: string, prompt: string): string
  /** The answer, once the CLI has exited 0. */
  reply(out: Output, tier: Tier, dir: string): Promise<Reply>
}

const CLAUDE_MODELS: Record<Tier, string> = { fast: 'haiku', smart: 'sonnet' }

/** One answer, nothing loaded: no tools, no settings (so no hooks or plugins), no MCP servers. */
const claude: AgentRunner = {
  args: (system, tier) => [
    '-p',
    '--model', CLAUDE_MODELS[tier],
    '--tools', '',
    '--setting-sources', '',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--system-prompt', system,
    '--output-format', 'json'
  ],
  stdin: (_system, prompt) => prompt,
  async reply({ stdout }, tier) {
    const model = CLAUDE_MODELS[tier]
    const out = JSON.parse(stdout) as { result?: string; is_error?: boolean; usage?: Record<string, number> }
    if (out.is_error || typeof out.result !== 'string') throw new Error(`Claude 回覆錯誤：${String(out.result ?? stdout).slice(0, 300)}`)
    const u = out.usage ?? {}
    const tokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0)
    return { answer: out.result, model: `claude ${model}`, tokens: tokens || undefined }
  }
}

const CODEX_EFFORT: Record<Tier, string> = { fast: 'low', smart: 'medium' }
const CODEX_ANSWER = 'answer.txt'

/** Codex prints "tokens used" and the count (on the same line or the next) when it finishes. */
function codexTokens(output: string): number | undefined {
  const used = /tokens used\D{0,4}([\d,]+)/i.exec(output)
  return used ? Number(used[1].replace(/,/g, '')) || undefined : undefined
}

/** Codex has no system prompt flag: the instructions go in front of the prompt. */
const codex: AgentRunner = {
  args: (_system, tier, dir) => [
    'exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only',
    '-c', `model_reasoning_effort="${CODEX_EFFORT[tier]}"`, '-o', join(dir, CODEX_ANSWER), '-'
  ],
  stdin: (system, prompt) => `${system}\n\n${prompt}`,
  reply: async ({ stdout, stderr }, _tier, dir) => ({
    answer: await readFile(join(dir, CODEX_ANSWER), 'utf8'),
    model: 'codex',
    tokens: codexTokens(`${stderr}\n${stdout}`)
  })
}

export const RUNNERS: Record<NarrationAgent, AgentRunner> = { claude, codex }

/** One answer from the agent, run in `dir` (an empty folder, so no project instructions load). */
export async function ask(agent: NarrationAgent, cli: string, system: string, prompt: string, tier: Tier, dir: string, signal: AbortSignal): Promise<Reply> {
  const runner = RUNNERS[agent]
  const out = await run(cli, runner.args(system, tier, dir), runner.stdin(system, prompt), dir, signal)
  return runner.reply(out, tier, dir)
}

/** The fields every saved answer carries: who wrote it, with what, at what cost, when. */
export const recordOf = (agent: NarrationAgent, reply: Reply): AgentRecord => ({
  agent,
  model: reply.model,
  ...(reply.tokens ? { tokens: reply.tokens } : {}),
  at: Date.now()
})

/** The agent to use: the one asked for, else one running in Orca now, else whichever is installed. */
export async function pickAgent(orca: OrcaWorkerApi, wanted: NarrationAgent | undefined): Promise<{ agent: NarrationAgent; cli: string }> {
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
      orca.log(`agents.list unavailable: ${errorText(err)}`)
    }
    order.push('claude', 'codex')
  }
  for (const agent of order) {
    const cli = findCli(agent)
    if (cli) return { agent, cli }
  }
  throw Object.assign(new Error(wanted ? `找不到 ${wanted} CLI` : '找不到 claude 或 codex CLI；請先安裝並登入其中一個'), { code: 'not_found' })
}

/** Saves a record in the plugin's storage (records are plain JSON; the API types it as JsonValue). */
export const saveRecord = (orca: OrcaWorkerApi, key: string, record: object) =>
  orca.storage.set(key, record as unknown as Parameters<typeof orca.storage.set>[1])
