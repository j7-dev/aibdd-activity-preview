// The cartoon version of a flow: an LLM adapts the flow into a storyboard in this small format, and
// the editor's stage (stage.ts) acts it out with its own drawn characters and props. The LLM never
// writes code; anything outside the format is dropped by validateStory.
import type { FlowGraph } from './to-mermaid'

export type CastKind = 'person' | 'system' | 'service' | 'bot'

export const PROPS = [
  'envelope', 'pass', 'key', 'gear', 'database', 'lock', 'bell', 'doc', 'money',
  'video', 'chat', 'clock', 'link', 'phone', 'user', 'tag', 'chart', 'calendar', 'gift', 'shield'
] as const
export type PropName = (typeof PROPS)[number]

export interface CastMember {
  id: string
  name: string
  kind: CastKind
}

export type StoryAction =
  | { do: 'enter' | 'exit' | 'ok' | 'fail'; who: string }
  | { do: 'screen'; who: string; title: string; lines?: string[] }
  | { do: 'send'; from: string; to: string; prop: PropName; label?: string }
  | { do: 'think'; who: string; prop?: PropName; label?: string }
  | { do: 'say'; who: string; text: string }

export interface StoryScene {
  /** The flow node this scene shows (`n3`), shown in the corner so the cartoon can be checked. */
  step?: string
  /** Set for a "what if" scene: the condition, shown as a banner. */
  if?: string
  line: string
  actions: StoryAction[]
}

export interface Story {
  title: string
  cast: CastMember[]
  scenes: StoryScene[]
}

export interface StoryRecord {
  story: Story
  agent: string
  model: string
  tokens?: number
  at: number
}

declare module 'orca' {
  interface PluginRequests {
    /**
     * Writes a storyboard in a process of its own (a minute or two, longer than a request may wait
     * and than a worker is sure to live). Ask again until it answers `done`; the record is then in
     * storage. `fresh` throws away a saved one and starts over.
     */
    'story.generate': { input: { key: string; prompt: string; ids: string[]; fresh?: boolean }; output: { status: 'running' | 'done' } }
  }
}

export const storyStorageKey = (key: string) => `story:${key}`

export const STORY_SYSTEM = `你是解說動畫的編劇兼分鏡師。使用者給你一個系統流程（節點表與連線），請改編成給完全不懂技術的人看的 2–4 分鐘動畫分鏡。
規則：
- 只能根據輸入的內容，不可以發明流程裡沒有的步驟或規則。可以用生活化比喻（例如 JWT → 通行證、資料庫 → 名冊）。
- 先演主線，再挑最多 3 個重要的「如果…」失敗或例外情況。總共 8–18 幕。
- 每幕一句旁白 line（繁體中文、口語、不超過 50 字），旁白要和動作一致。不要出現網址路徑、HTTP 方法、程式欄位、英文縮寫。
- 角色 cast 3–5 個：人用 person（取親切的名字並帶身分，例如「管理員小美」），後台系統用 system，外部服務（寄信、LINE、金流、直播平台）用 service，自動化程式用 bot。
- 動作 actions 依序播放，每幕 1–4 個，只能用：
  {"do":"enter","who":角色} 登場 / {"do":"exit","who":角色} 離場
  {"do":"screen","who":角色,"title":畫面標題,"lines":[最多3行短字]} 角色面前跳出手機或網頁畫面
  {"do":"send","from":角色,"to":角色,"prop":道具,"label":短字} 道具從一方飛到另一方（送資料、寄信、發通行證）
  {"do":"think","who":角色,"prop":道具,"label":短字} 角色在處理（例如 gear 轉動、database 查名冊）
  {"do":"say","who":角色,"text":短句} 對話泡泡
  {"do":"ok","who":角色} 成功打勾 / {"do":"fail","who":角色} 失敗打叉
- 道具 prop 只能用：envelope pass key gear database lock bell doc money video chat clock link phone user tag chart calendar gift shield
- 每幕的 step 填它對應的節點代號；「如果」幕加 "if":"條件短字"。
只輸出一個 JSON 物件：{"title":片名,"cast":[{"id":英文小寫代號,"name":名字,"kind":種類}],"scenes":[{"step":"n3","if":可省略,"line":旁白,"actions":[...]}]}，不要任何其他文字。`

/** The flow for the scriptwriter: steps and results as a table, then the arrows between them. */
export function storyPrompt(graph: FlowGraph, title: string | undefined): { prompt: string; ids: string[] } {
  const cell = (s: string) => s.replace(/[|\n]/g, ' ').trim()
  const kinds: Partial<Record<string, string>> = {
    step: '步驟', card: '步驟', decision: '判斷', outcome: '結果', 'outcome-ok': '成功結果', 'outcome-bad': '失敗結果', end: '結束'
  }
  const ids: string[] = []
  const rows: string[] = []
  for (const n of graph.nodes.values()) {
    const kind = kinds[n.kind]
    if (!kind) continue
    ids.push(n.id)
    rows.push([n.id, kind, cell(n.actor ?? (n.kind === 'step' || n.kind === 'card' ? '系統' : '-')), cell(n.text || '-')].join('|'))
  }
  const known = new Set(ids)
  // Edges between nodes the table lists; markers and fork bars are walked through.
  const arrows: string[] = []
  const out = new Map<string, typeof graph.edges>()
  for (const e of graph.edges) (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e)
  for (const e of graph.edges) {
    if (!known.has(e.from)) continue
    const targets = known.has(e.to) ? [e.to] : (out.get(e.to) ?? []).map((x) => x.to).filter((t) => known.has(t))
    for (const t of targets) arrows.push(`${e.from}>${t}${e.label ? `:${cell(e.label)}` : ''}${e.dashed ? '（回頭重來）' : ''}`)
  }
  return {
    prompt: `流程：${cell(title ?? '未命名流程')}\n節點（代號|類型|角色|內容）：\n${rows.join('\n')}\n連線（從>到:條件）：\n${arrows.join('\n')}`,
    ids
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

/**
 * Keeps what the stage can act out: known cast, known actions and props, short texts. Unknown
 * pieces are dropped (and counted), so one odd action never stops the cartoon.
 */
export function validateStory(raw: unknown, ids: string[]): { story: Story; dropped: number } {
  if (!raw || typeof raw !== 'object') throw new Error('劇本不是 JSON 物件')
  const r = raw as { title?: unknown; cast?: unknown; scenes?: unknown }
  let dropped = 0
  const kinds: CastKind[] = ['person', 'system', 'service', 'bot']
  const cast: CastMember[] = []
  for (const c of Array.isArray(r.cast) ? r.cast : []) {
    const id = str((c as CastMember)?.id, 24)
    const name = str((c as CastMember)?.name, 16)
    const kind = (c as CastMember)?.kind
    if (id && name && !cast.some((x) => x.id === id)) cast.push({ id, name, kind: kinds.includes(kind) ? kind : 'person' })
    else dropped++
  }
  if (!cast.length) throw new Error('劇本沒有角色')
  const castIds = new Set(cast.slice(0, 6).map((c) => c.id))
  cast.splice(6)
  const props = new Set<string>(PROPS)
  const known = new Set(ids)
  const scenes: StoryScene[] = []
  for (const s of Array.isArray(r.scenes) ? r.scenes.slice(0, 24) : []) {
    const scene = s as Record<string, unknown>
    const line = str(scene?.line, 90)
    if (!line) {
      dropped++
      continue
    }
    const actions: StoryAction[] = []
    for (const a of Array.isArray(scene.actions) ? scene.actions.slice(0, 6) : []) {
      const x = a as Record<string, unknown>
      const who = str(x?.who, 24)
      const okWho = who && castIds.has(who)
      switch (x?.do) {
        case 'enter':
        case 'exit':
        case 'ok':
        case 'fail':
          if (okWho) actions.push({ do: x.do, who })
          else dropped++
          break
        case 'screen': {
          const title = str(x.title, 18)
          const lines = Array.isArray(x.lines) ? x.lines.map((l) => str(l, 20)).filter((l): l is string => !!l).slice(0, 3) : []
          if (okWho && title) actions.push({ do: 'screen', who, title, lines })
          else dropped++
          break
        }
        case 'send': {
          const from = str(x.from, 24)
          const to = str(x.to, 24)
          const prop = str(x.prop, 16)
          const label = str(x.label, 12)
          if (from && to && castIds.has(from) && castIds.has(to) && from !== to && prop && props.has(prop)) {
            actions.push({ do: 'send', from, to, prop: prop as PropName, ...(label ? { label } : {}) })
          } else dropped++
          break
        }
        case 'think': {
          const prop = str(x.prop, 16)
          const label = str(x.label, 12)
          if (okWho) actions.push({ do: 'think', who, ...(prop && props.has(prop) ? { prop: prop as PropName } : {}), ...(label ? { label } : {}) })
          else dropped++
          break
        }
        case 'say': {
          const text = str(x.text, 40)
          if (okWho && text) actions.push({ do: 'say', who, text })
          else dropped++
          break
        }
        default:
          dropped++
      }
    }
    const step = str(scene.step, 12)
    const cond = str(scene.if, 20)
    scenes.push({ ...(step && known.has(step) ? { step } : {}), ...(cond ? { if: cond } : {}), line, actions })
  }
  if (!scenes.length) throw new Error('劇本沒有可以演的場景')
  return { story: { title: str(r.title, 30) ?? '流程動畫', cast, scenes }, dropped }
}

/** The JSON object in a model's answer. */
export function parseStoryAnswer(answer: string, ids: string[]): { story: Story; dropped: number } {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('回覆裡沒有 JSON 物件')
  return validateStory(JSON.parse(answer.slice(start, end + 1)), ids)
}

export function isStoryRecord(v: unknown): v is StoryRecord {
  const r = v as StoryRecord | null
  return !!r && typeof r === 'object' && !!r.story && Array.isArray(r.story.scenes) && Array.isArray(r.story.cast)
}
