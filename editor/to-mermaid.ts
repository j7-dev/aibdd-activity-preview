import type { Activity, DecisionItem, ForkItem, Item, Note, StepItem, Warning } from './parse'

export type Direction = 'TD' | 'LR'

export interface RenderOptions {
  direction?: Direction
  /** Show the parenthetical detail of each step and its spec file name. */
  details?: boolean
}

export interface NoteEntry {
  where: string
  category: string
  text: string
  line: number
}

export type GraphNodeKind = 'step' | 'card' | 'decision' | 'outcome' | 'outcome-bad' | 'outcome-ok' | 'start' | 'end' | 'bar' | 'missing'

/** What a drawn node stands for, so the player can walk the flow and narrate it. */
export interface GraphNode {
  id: string
  kind: GraphNodeKind
  /** Plain text: the short title of a card, the question of a decision, the words of an outcome. */
  text: string
  actor?: string
  /** The STEP id in the file (`1`, `2a`), for cards that are steps. */
  stepId?: string
  section?: string
}

export interface GraphEdge {
  from: string
  to: string
  label?: string
  dashed: boolean
  /** Mermaid's id for the drawn edge: `L_<from>_<to>_<n>`, n counting repeats of the same pair. */
  key: string
}

/** Nodes in drawing order, edges in drawing order. */
export interface FlowGraph {
  nodes: Map<string, GraphNode>
  edges: GraphEdge[]
}

export interface MermaidResult {
  code: string
  graph: FlowGraph
  notes: NoteEntry[]
  warnings: Warning[]
  /** Actor name → colour index, for the legend. */
  actorClasses: Map<string, number>
}

/** One colour per actor; the editor tints cards with it and uses it for the actor name. */
export const ACTOR_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#ef4444', '#84cc16']

const HTTP_REASONS: Record<string, string> = {
  '200': 'OK',
  '201': 'Created',
  '204': 'No Content',
  '400': 'Bad Request',
  '401': 'Unauthorized',
  '403': 'Forbidden',
  '404': 'Not Found',
  '409': 'Conflict',
  '410': 'Gone',
  '422': 'Unprocessable',
  '429': 'Too Many Requests',
  '500': 'Server Error',
  '503': 'Unavailable'
}

const NEGATIVE = /錯誤|失敗|拒絕|失效|不存在|無效|過期|封鎖|禁止|不足|逾時|invalid|error|denied|fail/i

interface FrontierEntry {
  from: string
  label?: string
}

interface PendingRef {
  from: string
  label?: string
  target: { kind: 'step' | 'decision'; id: string }
  dashed: boolean
  line: number
}

/** Escapes text for a quoted Mermaid label (entity codes, so no character can end the string). */
export function esc(text: string): string {
  return text
    .replace(/#/g, '#35;')
    .replace(/"/g, '#quot;')
    .replace(/</g, '#lt;')
    .replace(/>/g, '#gt;')
    .replace(/\|/g, '#124;')
    .replace(/\s+/g, ' ')
    .trim()
}

function fileName(binding: string): string {
  return binding.split('/').pop() ?? binding
}

function stem(binding: string): string {
  return fileName(binding).replace(/\.(feature|md)$/i, '')
}

/**
 * Splits a step sentence into a short title and the rest: parenthetical asides go to the detail,
 * and a long title is cut at its first full-width colon.
 *   "系統驗證每個請求：簽章、版本號（被撤銷回 401）" → { title: "系統驗證每個請求", detail: "簽章、版本號；被撤銷回 401" }
 */
export function splitLabel(label: string): { title: string; detail?: string } {
  const asides: string[] = []
  let title = label
    .replace(/[（(]([^（）()]*)[）)]/g, (_, inner: string) => {
      if (inner.trim()) asides.push(inner.trim())
      return ' '
    })
    .replace(/\s+/g, ' ')
    .trim()
  if (!title) return { title: label.trim() }
  const colon = title.indexOf('：')
  if (title.length > 22 && colon > 3) {
    asides.unshift(title.slice(colon + 1).trim())
    title = title.slice(0, colon).trim()
  }
  return { title, detail: asides.filter(Boolean).join('；') || undefined }
}

const span = (cls: string, html: string) => `<span class='ap-${cls}'>${html}</span>`

export function toMermaid(activity: Activity, options: Direction | RenderOptions = {}): MermaidResult {
  const opts: RenderOptions = typeof options === 'string' ? { direction: options } : options
  const direction = opts.direction ?? 'TD'
  const details = opts.details ?? false
  const notes: NoteEntry[] = []
  const warnings: Warning[] = [...activity.warnings]
  const actorClasses = new Map<string, number>()
  const actorClass = (name: string | undefined): string => {
    if (!name) return 'sys'
    let i = actorClasses.get(name)
    if (i === undefined) {
      i = actorClasses.size % ACTOR_COLORS.length
      actorClasses.set(name, i)
    }
    return `a${i}`
  }
  for (const actor of activity.actors) {
    actorClass(actor.name)
    if (actor.note) notes.push({ where: actor.name, ...actor.note, line: actor.line })
  }

  // Every step id, so a bare-number branch target (`-> 403`) can tell a step from an outcome.
  const stepIds = new Set<string>()
  const walk = (items: Item[], visit: (item: Item) => void) => {
    for (const item of items) {
      visit(item)
      if (item.kind === 'decision') for (const b of item.branches) walk(b.body, visit)
      else if (item.kind === 'fork') for (const p of item.paths) walk(p.body, visit)
    }
  }
  walk(activity.items, (item) => {
    if (item.kind === 'step') stepIds.add(item.id)
  })

  // Steps a loose-dialect decision points at get their flow from that decision only.
  const refTargets = new Set<string>()
  walk(activity.items, (item) => {
    if (item.kind !== 'decision') return
    for (const r of item.refs) {
      if (r.target.kind === 'step' || (r.target.kind === 'number' && stepIds.has(r.target.id))) refTargets.add(r.target.id)
    }
  })

  const sections: { title: string | null; nodes: string[] }[] = [{ title: null, nodes: [] }]
  const edges: string[] = []
  const pending: PendingRef[] = []
  const stepNodes = new Map<string, string>()
  const decisionNodes = new Map<string, string>()
  let counter = 0
  const newId = () => `n${++counter}`
  const addNode = (def: string) => sections[sections.length - 1].nodes.push(def)
  const graph: FlowGraph = { nodes: new Map(), edges: [] }
  const meta = (id: string, node: Omit<GraphNode, 'id' | 'section'>) => {
    const section = sections[sections.length - 1].title ?? undefined
    graph.nodes.set(id, { id, ...node, ...(section ? { section } : {}) })
  }
  const pairCount = new Map<string, number>()
  const edge = (from: string, to: string, label?: string, dashed = false) => {
    const pair = `${from}_${to}`
    const n = pairCount.get(pair) ?? 0
    pairCount.set(pair, n + 1)
    graph.edges.push({ from, to, ...(label ? { label } : {}), dashed, key: `L_${pair}_${n}` })
    const arrow = dashed ? '-.->' : '-->'
    edges.push(label ? `  ${from} ${arrow}|"${esc(label)}"| ${to}` : `  ${from} ${arrow} ${to}`)
  }
  const connect = (frontier: FrontierEntry[], to: string) => {
    for (const f of frontier) edge(f.from, to, f.label)
  }
  const noteMark = (note: Note | undefined) => (note ? span('note', '📝') : '')

  /** A card: number badge and actor on top, a short title, then (with details) the rest and the file. */
  const card = (badge: string | undefined, actor: string | undefined, label: string | undefined, binding: string | undefined, note?: Note) => {
    const text = label ?? (binding ? stem(binding) : '')
    const { title, detail } = splitLabel(text)
    const head = [badge ? span('num', esc(badge)) : '', span('actor', esc(actor ?? '系統')), noteMark(note)].join('')
    const parts = [span('head', head)]
    if (title) parts.push(span('title', esc(title)))
    if (details && detail) parts.push(span('detail', esc(detail)))
    if (details && binding && label) parts.push(span('file', esc(fileName(binding))))
    return parts.join('')
  }

  const cardTitle = (label: string | undefined, binding: string | undefined) => splitLabel(label ?? (binding ? stem(binding) : '')).title

  const stepNode = (step: StepItem): string => {
    const id = newId()
    if (!stepNodes.has(step.id)) stepNodes.set(step.id, id)
    const badge = /^[0-9]+/.exec(step.id)?.[0] ?? step.id
    addNode(`  ${id}("${card(badge, step.actor, step.label, step.binding, step.note)}"):::${actorClass(step.actor)}`)
    meta(id, { kind: 'step', text: cardTitle(step.label, step.binding), ...(step.actor ? { actor: step.actor } : {}), stepId: step.id })
    if (step.note) notes.push({ where: `步驟 ${step.id}`, ...step.note, line: step.line })
    return id
  }

  /** An end result of a branch. An error result ends the flow; any other result flows on. */
  const outcomeNode = (text: string): { id: string; terminal: boolean } => {
    const id = newId()
    const t = text.trim()
    // "403" or "403 目前不開放報名": an HTTP status, with the project's own words or the standard reason.
    const http = /^([1-5][0-9][0-9])(?:\s+(.+))?$/.exec(t)
    let cls = 'outcome'
    if ((http && /^[45]/.test(http[1])) || NEGATIVE.test(t)) cls = 'outcome-bad'
    else if (http && http[1].startsWith('2')) cls = 'outcome-ok'
    const words = http ? (http[2] ?? HTTP_REASONS[http[1]]) : undefined
    const label = http ? `${span('code', http[1])}${words ? ` ${esc(words)}` : ''}` : esc(t)
    addNode(`  ${id}(["${label}"]):::${cls}`)
    meta(id, { kind: cls as GraphNodeKind, text: http ? `${http[1]}${words ? ` ${words}` : ''}` : t })
    return { id, terminal: cls === 'outcome-bad' }
  }

  const sequence = (items: Item[], start: FrontierEntry[]): FrontierEntry[] => {
    let frontier = start
    for (const item of items) {
      switch (item.kind) {
        case 'section':
          sections.push({ title: item.title, nodes: [] })
          frontier = []
          break
        case 'initial': {
          const id = newId()
          addNode(`  ${id}(("開始")):::marker`)
          meta(id, { kind: 'start', text: '開始' })
          connect(frontier, id)
          frontier = [{ from: id }]
          break
        }
        case 'final': {
          const id = newId()
          addNode(`  ${id}((("結束"))):::marker`)
          meta(id, { kind: 'end', text: '結束' })
          connect(frontier, id)
          frontier = []
          break
        }
        case 'step': {
          const id = stepNode(item)
          if (!refTargets.has(item.id)) connect(frontier, id)
          frontier = [{ from: id }]
          break
        }
        case 'decision':
          frontier = decision(item, frontier)
          break
        case 'fork':
          frontier = fork(item, frontier)
          break
      }
    }
    return frontier
  }

  const decision = (d: DecisionItem, frontier: FrontierEntry[]): FrontierEntry[] => {
    if (d.note) notes.push({ where: d.description ?? `判斷（第 ${d.line} 行）`, ...d.note, line: d.line })
    // A decision with no question of its own, right after one card, needs no node: its branches
    // leave that card directly, each labelled with its condition.
    let id: string
    if (!d.description && frontier.length === 1 && !frontier[0].label) {
      id = frontier[0].from
    } else {
      id = newId()
      addNode(`  ${id}{"${noteMark(d.note)}${esc(d.description ?? '?')}"}:::decision`)
      meta(id, { kind: 'decision', text: d.description ?? '' })
      connect(frontier, id)
    }
    if (!decisionNodes.has(d.id)) decisionNodes.set(d.id, id)
    const out: FrontierEntry[] = []
    for (const r of d.refs) {
      const t = r.target
      if (t.kind === 'text' || (t.kind === 'number' && !stepIds.has(t.id))) {
        const leaf = outcomeNode(t.kind === 'text' ? t.text : t.id)
        edge(id, leaf.id, r.guard || undefined)
        if (!leaf.terminal) out.push({ from: leaf.id })
      } else {
        const kind = t.kind === 'decision' ? 'decision' : 'step'
        pending.push({ from: id, label: r.guard || undefined, target: { kind, id: t.id }, dashed: false, line: r.line })
      }
    }
    for (const b of d.branches) {
      let f: FrontierEntry[] = [{ from: id, label: b.guard || undefined }]
      if (b.note) notes.push({ where: `分支「${b.guard}」`, ...b.note, line: b.line })
      if (b.actor || b.binding) {
        const node = newId()
        addNode(`  ${node}("${card(undefined, b.actor, undefined, b.binding, b.note)}"):::${actorClass(b.actor)}`)
        meta(node, { kind: 'card', text: cardTitle(undefined, b.binding), ...(b.actor ? { actor: b.actor } : {}) })
        connect(f, node)
        f = [{ from: node }]
      }
      f = sequence(b.body, f)
      if (b.loopTarget) {
        const kind = /^[0-9]+$/.test(b.loopTarget) ? 'step' : 'decision'
        for (const e of f) pending.push({ from: e.from, label: e.label ?? '重來', target: { kind, id: b.loopTarget }, dashed: true, line: b.line })
      } else {
        out.push(...f)
      }
    }
    return out
  }

  const fork = (fk: ForkItem, frontier: FrontierEntry[]): FrontierEntry[] => {
    const forkId = newId()
    addNode(`  ${forkId}@{ shape: fork, label: " " }`)
    meta(forkId, { kind: 'bar', text: '' })
    addNode(`  class ${forkId} bar`)
    connect(frontier, forkId)
    const ends: FrontierEntry[] = []
    for (const p of fk.paths) {
      let f: FrontierEntry[] = [{ from: forkId }]
      if (p.note) notes.push({ where: '並行', ...p.note, line: p.line })
      if (p.actor || p.binding) {
        const node = newId()
        addNode(`  ${node}("${card(undefined, p.actor, undefined, p.binding, p.note)}"):::${actorClass(p.actor)}`)
        meta(node, { kind: 'card', text: cardTitle(undefined, p.binding), ...(p.actor ? { actor: p.actor } : {}) })
        connect(f, node)
        f = [{ from: node }]
      }
      ends.push(...sequence(p.body, f))
    }
    const joinId = newId()
    addNode(`  ${joinId}@{ shape: fork, label: " " }`)
    meta(joinId, { kind: 'bar', text: '' })
    addNode(`  class ${joinId} bar`)
    connect(ends, joinId)
    return [{ from: joinId }]
  }

  sequence(activity.items, [])

  for (const p of pending) {
    let to = p.target.kind === 'step' ? stepNodes.get(p.target.id) : decisionNodes.get(p.target.id)
    if (!to) {
      to = newId()
      sections[0].nodes.push(`  ${to}("⚠ ${p.target.kind === 'step' ? 'STEP' : 'DECISION'} ${esc(p.target.id)} 不存在"):::missing`)
      graph.nodes.set(to, { id: to, kind: 'missing', text: `${p.target.kind === 'step' ? 'STEP' : 'DECISION'} ${p.target.id} 不存在` })
      warnings.push({ line: p.line, message: `指向不存在的 ${p.target.kind === 'step' ? 'STEP' : 'DECISION'}:${p.target.id}` })
    }
    edge(p.from, to, p.label, p.dashed)
  }

  const out: string[] = [`flowchart ${direction}`]
  const drawn: string[] = []
  sections.forEach((s, i) => {
    if (s.title === null) {
      out.push(...s.nodes)
    } else if (s.nodes.length) {
      out.push(`  subgraph sec${i}["${esc(s.title)}"]`, `    direction ${direction}`, ...s.nodes.map((n) => `  ${n}`), '  end')
      drawn.push(`sec${i}`)
    }
  })
  out.push(...edges)
  // Invisible links keep sections in reading order (stacked along the flow direction) instead of
  // side by side, which is how Mermaid places subgraphs that share no edge.
  for (let i = 1; i < drawn.length; i++) out.push(`  ${drawn[i - 1]} ~~~ ${drawn[i]}`)
  // Colours are set by the editor's stylesheet from Orca's theme; these classes only name the roles.
  for (const role of [...ACTOR_COLORS.map((_, i) => `a${i}`), 'sys', 'decision', 'outcome', 'outcome-bad', 'outcome-ok', 'marker', 'missing', 'bar']) {
    out.push(`  classDef ${role} stroke-width:1.5px`)
  }
  return { code: out.join('\n'), graph, notes, warnings, actorClasses }
}
