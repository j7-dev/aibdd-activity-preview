import type { FlowGraph, GraphEdge, GraphNode } from './graph'

/** One beat of the playback: what is lit, what is framed, and the line shown under it. */
export interface Scene {
  /** Nodes framed and lit. Empty means the whole diagram. */
  focus: string[]
  /** Edge keys (`L_n1_n2_0`) drawn as travelled in this scene. */
  edges: string[]
  caption: string
  tone: 'intro' | 'step' | 'choice' | 'branch' | 'bad' | 'ok' | 'loop' | 'end'
  /** Who acts in this scene, shown as a chip before the caption. */
  speaker?: string
  /** The node this scene is about; narration is looked up by it. */
  node?: string
  /** The way in (`如果「失敗」 → `), kept in front of a narrated line. */
  lead?: string
}

/** Plain-language lines that replace the generated captions, keyed by node id (and `_intro`). */
export type Narration = Record<string, string>

export interface TourOptions {
  title?: string
  narration?: Narration
  /** Safety cap: a tangled file still plays in reasonable time. */
  maxScenes?: number
}

// Words in a branch label (`是`, `否`, `未登入`): short conditions, so even a bare 不 or 否 counts.
// Outcome text is judged separately (BAD_OUTCOME in to-mermaid.ts), with stricter words.
const POSITIVE = /是|成功|通過|有效|正確|允許|存在|已登入|ok|yes|pass|valid|true/i
const OTHERWISE = /^(否則|其他|其餘|其它|else|otherwise|default)/i
const NEGATIVE_BRANCH = /否|不|未|失敗|錯|無效|拒|過期|逾時|超過|封鎖|停用|取消|no\b|fail|invalid|false|error/i

/** Lower is more likely the main path: the happy branch, not an error, not a loop back. */
function score(edge: GraphEdge, target: GraphNode | undefined): number {
  let s = 0
  if (target?.kind === 'outcome-bad' || target?.kind === 'missing') s += 100
  if (edge.dashed) s += 50
  const label = edge.label ?? ''
  // "否則" / "其他情況" is the ordinary case, not a "no".
  if (OTHERWISE.test(label)) return s - 3
  if (NEGATIVE_BRANCH.test(label)) s += 10
  if (POSITIVE.test(label)) s -= 5
  return s
}

/** A condition as said aloud: asides in brackets dropped (`失敗（限流）` → `失敗`). */
const spoken = (text: string) => text.replace(/[（(][^（）()]*[）)]/g, '').replace(/\s+/g, ' ').trim() || text.trim()
const quote = (text: string | undefined) => (text ? `「${spoken(text)}」` : '')

/**
 * Orders the flow into scenes: an overview, the main path from top to bottom (taking the happy
 * branch at each fork in the road), then every other branch as a short "what if" from the point it
 * leaves until it ends or rejoins a step already shown.
 */
export function buildTour(graph: FlowGraph, options: TourOptions = {}): Scene[] {
  const max = options.maxScenes ?? 160
  const narration = options.narration ?? {}
  const nodes = graph.nodes
  const outgoing = new Map<string, GraphEdge[]>()
  const incoming = new Map<string, GraphEdge[]>()
  for (const e of graph.edges) {
    ;(outgoing.get(e.from) ?? outgoing.set(e.from, []).get(e.from)!).push(e)
    ;(incoming.get(e.to) ?? incoming.set(e.to, []).get(e.to)!).push(e)
  }
  const solidIn = (id: string) => (incoming.get(id) ?? []).filter((e) => !e.dashed)

  const scenes: Scene[] = []
  const visited = new Set<string>()
  const deferred: GraphEdge[] = []
  const title = (id: string) => nodes.get(id)?.text || '這一步'
  const say = (scene: Scene) => {
    if (scenes.length >= max) return
    const narrated = scene.tone === 'step' || scene.tone === 'bad' || scene.tone === 'ok'
    const line = narrated && scene.node ? narration[scene.node] : undefined
    scenes.push(line ? { ...scene, caption: `${scene.lead ?? ''}${line}` } : scene)
  }

  const steps = [...nodes.values()].filter((n) => n.kind === 'step' || n.kind === 'card')
  const actors = [...new Set(steps.map((n) => n.actor ?? '系統'))]
  const introLine =
    narration._intro ??
    `${options.title ? `${options.title}。` : ''}這個流程有 ${steps.length} 個步驟，參與者：${actors.join('、')}。`
  scenes.push({ focus: [], edges: [], caption: introLine, tone: 'intro' })

  /** The scene for arriving at a node, or none for nodes that carry no meaning of their own. */
  const arrive = (node: GraphNode, via: GraphEdge | undefined, prefix: string) => {
    const edges = via ? [via.key] : []
    const lead = prefix + (via?.label && !prefix ? `${quote(via.label)} → ` : '')
    switch (node.kind) {
      case 'start':
        return
      case 'step':
      case 'card':
        say({ focus: [node.id], edges, caption: `${lead}${node.text}`, tone: 'step', speaker: node.actor ?? '系統', node: node.id, lead })
        return
      case 'decision':
        say({ focus: [node.id], edges, caption: `${lead}判斷：${node.text || '接下來要看情況'}`, tone: 'choice', node: node.id })
        return
      case 'outcome-bad':
        say({ focus: [node.id], edges, caption: `${lead}結果：${node.text}，流程在這裡結束。`, tone: 'bad', node: node.id, lead })
        return
      case 'outcome-ok':
        say({ focus: [node.id], edges, caption: `${lead}結果：${node.text}`, tone: 'ok', node: node.id, lead })
        return
      case 'outcome':
        say({ focus: [node.id], edges, caption: `${lead}結果：${node.text}`, tone: 'step', node: node.id, lead })
        return
      case 'missing':
        say({ focus: [node.id], edges, caption: `${lead}⚠ ${node.text}`, tone: 'bad', node: node.id })
        return
      case 'end':
        say({ focus: [node.id], edges, caption: `${lead}流程結束。`, tone: 'end', node: node.id })
        return
      case 'bar': {
        const outs = outgoing.get(node.id) ?? []
        if (outs.length > 1) {
          say({ focus: [node.id, ...outs.map((e) => e.to)], edges: [...edges, ...outs.map((e) => e.key)], caption: `${lead}接下來 ${outs.length} 件事同時進行。`, tone: 'choice' })
        } else if (solidIn(node.id).length > 1) {
          say({ focus: [node.id], edges, caption: '全部完成後，再一起往下走。', tone: 'step' })
        }
        return
      }
    }
  }

  const walk = (start: string, via: GraphEdge | undefined, prefix = '') => {
    let cur: string | undefined = start
    while (cur && scenes.length < max) {
      const node = nodes.get(cur)
      if (!node) return
      if (visited.has(cur)) {
        if (via) {
          const loop = via.dashed
          say({
            focus: [via.from, cur],
            edges: [via.key],
            caption: loop
              ? `${prefix || (via.label && via.label !== '重來' ? `${quote(via.label)}就` : '')}回到${quote(title(cur))}重來。`
              : `${prefix}${via.label && !prefix ? `${quote(via.label)} → ` : ''}接回${quote(title(cur))}。`,
            tone: 'loop'
          })
        }
        return
      }
      // A join waits until every parallel path has reached it; the last one carries on.
      if (node.kind === 'bar' && solidIn(cur).length > 1 && !solidIn(cur).every((e) => visited.has(e.from))) return
      visited.add(cur)
      const outs: GraphEdge[] = outgoing.get(cur) ?? []
      // A decision with several ways out is told in one scene, together with its options (below).
      const told = node.kind === 'decision' && outs.length > 1
      if (!told) arrive(node, via, prefix)
      if (!outs.length) return
      if (node.kind === 'bar' && outs.length > 1) {
        for (const e of outs) walk(e.to, e)
        return
      }
      if (!told) prefix = ''
      if (outs.length === 1) {
        via = outs[0]
        cur = outs[0].to
        continue
      }
      const ranked = outs
        .map((e, i) => ({ e, i, s: score(e, nodes.get(e.to)) }))
        .sort((a, b) => a.s - b.s || a.i - b.i)
        .map((r) => r.e)
      const best = ranked[0]
      deferred.push(...ranked.slice(1))
      const labels = outs.map((e) => e.label).filter(Boolean) as string[]
      const first = `先看${quote(best.label) || '第一種'}。`
      const ways = labels.length
        ? `分成 ${outs.length} 種情況：${labels.map((l) => quote(l)).join('、')}。${first}`
        : `分成 ${outs.length} 種情況，${first}`
      say({
        focus: [cur, ...outs.map((e) => e.to)],
        edges: [...(told && via ? [via.key] : []), ...outs.map((e) => e.key)],
        caption: told ? `${prefix}判斷：${node.text || '要看情況'}　${ways}` : `接下來${ways}`,
        tone: 'choice',
        node: cur
      })
      prefix = ''
      via = best
      cur = best.to
    }
  }

  // The main path, section by section: each node nobody flows into starts a stretch.
  let lastSection: string | undefined
  for (const node of nodes.values()) {
    if (visited.has(node.id) || solidIn(node.id).length || node.kind === 'missing') continue
    if (node.section && node.section !== lastSection && scenes.length > 1) {
      say({ focus: [node.id], edges: [], caption: `下一段：${node.section}`, tone: 'intro' })
    }
    lastSection = node.section
    walk(node.id, undefined)
  }

  if (deferred.length) {
    say({ focus: [], edges: [], caption: `主線看完了。接下來看其他 ${deferred.length} 種情況。`, tone: 'branch' })
    for (let i = 0; i < deferred.length && scenes.length < max; i++) {
      const e = deferred[i]
      walk(e.to, e, e.label ? `如果${quote(e.label)} → ` : '另一種情況 → ')
    }
  }

  say({ focus: [], edges: [], caption: '以上就是完整流程。', tone: 'end' })
  return scenes
}
