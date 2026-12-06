// Plain-language narration for the player, written once per flow by the LLM CLI the person already
// uses (Claude Code or Codex), then kept in the plugin's storage keyed by a hash of the prompt.
// Imported by the editor (to build the prompt and read the cache) and by the worker (to run the CLI).
import type { FlowGraph } from './to-mermaid'

export type NarrationAgent = 'claude' | 'codex'

export interface NarrationRequest {
  /** Storage key the answer is kept under: a hash of `prompt`. */
  key: string
  prompt: string
  /** Node ids the answer may use; anything else in the answer is dropped. */
  ids: string[]
  /** Omit to let the worker pick: an agent running in Orca right now, else whichever CLI is installed. */
  agent?: NarrationAgent
}

export interface NarrationRecord {
  lines: Record<string, string>
  agent: NarrationAgent
  model: string
  /** Tokens the call used, when the CLI reports them. */
  tokens?: number
  at: number
}

declare module 'orca' {
  interface PluginRequests {
    'narration.generate': { input: NarrationRequest; output: NarrationRecord }
    /** One caption read aloud: an mp3, base64. */
    'speech.synthesize': { input: { text: string; voice: string; force?: boolean }; output: { audio: string; mime: string; engine: string; voice: string } }
  }
}

export const storageKey = (key: string) => `narration:${key}`

/** The instructions; kept short, since they are sent with every call. */
export const NARRATION_SYSTEM = [
  '你是產品導覽影片的旁白。使用者給你一個流程的節點清單，每行：代號|類型|角色|內容|進入條件。',
  '為每個節點寫一句給完全不懂技術的人聽的旁白：繁體中文、口語、每句不超過 40 字。',
  '不要出現網址路徑、HTTP 方法、程式欄位、英文縮寫或狀態碼，改用白話（例如 401 → 登入失敗）。',
  '用角色當主詞並翻成中文（例如 Admin → 管理員、LiffUser → 已登入的觀眾）。進入條件畫面上會另外顯示，不要重複。',
  '另外加一個 key "_intro"：一兩句說明這個流程讓誰完成什麼事。',
  '只輸出一個 JSON 物件：key 是節點代號，value 是旁白。不要輸出任何其他文字。'
].join('\n')

const KIND_WORDS: Partial<Record<string, string>> = {
  step: '步驟',
  card: '步驟',
  outcome: '結果',
  'outcome-ok': '成功結果',
  'outcome-bad': '失敗結果，流程結束'
}

/**
 * The flow as a compact table: one line per step or result, nothing the narration does not need
 * (no spec file names, no notes), so a 30-step flow is about 1–2k tokens in.
 */
export function narrationPrompt(graph: FlowGraph, title: string | undefined): { prompt: string; ids: string[] } {
  const conditions = new Map<string, Set<string>>()
  for (const e of graph.edges) {
    if (!e.label || e.dashed) continue
    ;(conditions.get(e.to) ?? conditions.set(e.to, new Set()).get(e.to)!).add(e.label)
  }
  const ids: string[] = []
  const rows: string[] = []
  const cell = (s: string) => s.replace(/[|\n]/g, ' ').trim()
  for (const n of graph.nodes.values()) {
    const kind = KIND_WORDS[n.kind]
    if (!kind || !n.text) continue
    ids.push(n.id)
    const cond = [...(conditions.get(n.id) ?? [])].map(cell).join(' / ')
    rows.push([n.id, kind, cell(n.actor ?? '系統'), cell(n.text), cond].join('|'))
  }
  return { prompt: `流程：${cell(title ?? '未命名流程')}\n${rows.join('\n')}`, ids }
}

/** The JSON object out of a model's answer, keeping only known ids and short strings. */
export function parseNarration(answer: string, ids: string[]): Record<string, string> {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('回覆裡沒有 JSON 物件')
  const raw = JSON.parse(answer.slice(start, end + 1)) as unknown
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('回覆不是 JSON 物件')
  const allowed = new Set([...ids, '_intro'])
  const lines: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (allowed.has(k) && typeof v === 'string' && v.trim()) lines[k] = v.trim().slice(0, 160)
  }
  if (!Object.keys(lines).length) throw new Error('回覆裡沒有可用的旁白')
  return lines
}

export function isNarrationRecord(value: unknown): value is NarrationRecord {
  const v = value as NarrationRecord | null
  return !!v && typeof v === 'object' && !!v.lines && typeof v.lines === 'object' && typeof v.agent === 'string'
}
