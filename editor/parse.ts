/**
 * Parser for `.activity` files (the AIBDD activity DSL).
 *
 * Two dialects are accepted, also mixed in one file:
 *  - strict v7:  `[STEP:1] @Actor label {binding}`, `[DECISION:2a] ...`, `[BRANCH:2a:guard]`,
 *                `[BRANCH:2a:guard -> 3]`, `[MERGE:2a]`, `[FORK:3a]`, `[PARALLEL:3a]`, `[JOIN:3a]`,
 *                `[INITIAL]`, `[FINAL]`, `[ACTIVITY] name`, `[ACTOR] name -> {binding}`.
 *  - loose:      the same keywords without brackets (`STEP:1 ...`, `DECISION:2a`), decisions whose
 *                branches are `-> guard -> STEP:3` (or `-> guard -> free text`), `# ...` comment
 *                lines as the title (first one) and section headers (later ones).
 *
 * The parser never throws: lines it cannot read become warnings.
 */

export interface Note {
  category: string
  text: string
}

export interface Warning {
  line: number
  message: string
}

export interface Actor {
  name: string
  binding?: string
  note?: Note
  line: number
}

export interface StepItem {
  kind: 'step'
  id: string
  actor?: string
  label?: string
  binding?: string
  note?: Note
  line: number
}

export interface Branch {
  guard: string
  /** `-> 3` (a step) or `-> 4a` (a decision): the branch loops back there instead of merging. */
  loopTarget?: string
  actor?: string
  binding?: string
  note?: Note
  body: Item[]
  line: number
}

export type RefTarget =
  | { kind: 'step'; id: string }
  | { kind: 'decision'; id: string }
  /** A bare number (`-> 403`): a step when one has that id, otherwise an outcome such as an HTTP status. */
  | { kind: 'number'; id: string }
  | { kind: 'text'; text: string }

/** A loose-dialect branch: `-> guard -> target`. */
export interface RefBranch {
  guard: string
  target: RefTarget
  line: number
}

export interface DecisionItem {
  kind: 'decision'
  id: string
  description?: string
  note?: Note
  branches: Branch[]
  refs: RefBranch[]
  line: number
}

export interface ParallelPath {
  actor?: string
  binding?: string
  note?: Note
  body: Item[]
  line: number
}

export interface ForkItem {
  kind: 'fork'
  id: string
  paths: ParallelPath[]
  line: number
}

export interface MarkerItem {
  kind: 'initial' | 'final'
  line: number
}

export interface SectionItem {
  kind: 'section'
  title: string
  line: number
}

export type Item = StepItem | DecisionItem | ForkItem | MarkerItem | SectionItem

export interface Activity {
  title?: string
  actors: Actor[]
  items: Item[]
  warnings: Warning[]
}

type Ctx =
  | { kind: 'root'; body: Item[] }
  | { kind: 'decision'; item: DecisionItem; body: Item[] }
  | { kind: 'branch'; decision: DecisionItem; body: Item[] }
  | { kind: 'fork'; item: ForkItem; body: Item[] }
  | { kind: 'path'; fork: ForkItem; body: Item[] }

const KEYWORDS = new Set([
  'ACTIVITY',
  'ACTOR',
  'INITIAL',
  'FINAL',
  'STEP',
  'DECISION',
  'BRANCH',
  'MERGE',
  'FORK',
  'PARALLEL',
  'JOIN'
])

const NOTE_RE = /^CiC\(\s*([A-Za-z]+)\s*\)\s*:?\s*(.*)$/

function parseNote(text: string): Note {
  const m = NOTE_RE.exec(text.trim())
  return m ? { category: m[1].toUpperCase(), text: m[2].trim() } : { category: 'NOTE', text: text.trim() }
}

/** Splits `body # comment` on the first `#` preceded by whitespace and outside `{...}`. */
function splitComment(line: string): { body: string; comment?: string } {
  let depth = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '{') depth++
    else if (ch === '}') depth = Math.max(0, depth - 1)
    else if (ch === '#' && depth === 0 && i > 0 && /\s/.test(line[i - 1])) {
      return { body: line.slice(0, i).trimEnd(), comment: line.slice(i + 1).trim() }
    }
  }
  return { body: line }
}

interface Tail {
  actor?: string
  label?: string
  binding?: string
}

/** Reads `@actor label {binding}` (every part optional). */
function parseTail(rest: string): Tail {
  let s = rest.trim()
  let binding: string | undefined
  const b = /\{([^{}]*)\}\s*$/.exec(s)
  if (b) {
    binding = b[1].trim() || undefined
    s = s.slice(0, b.index).trim()
  }
  s = s.replace(/\s*->\s*$/, '').trim()
  let actor: string | undefined
  const a = /^@(\S+)/.exec(s)
  if (a) {
    actor = a[1]
    s = s.slice(a[0].length).trim()
  }
  return { actor, label: s || undefined, binding }
}

function cleanHeading(comment: string): string {
  return comment
    .replace(/^#+/, '')
    .replace(/^[\s─━═\-=*~_]+|[\s─━═\-=*~_]+$/g, '')
    .trim()
}

function parseRefTarget(text: string): RefTarget {
  const t = text.trim()
  const step = /^\[?STEP:([0-9][0-9a-z]*)\]?$/i.exec(t)
  if (step) return { kind: 'step', id: step[1] }
  const dec = /^\[?DECISION:([0-9][0-9a-z]*)\]?$/i.exec(t)
  if (dec) return { kind: 'decision', id: dec[1] }
  if (/^[0-9]+$/.test(t)) return { kind: 'number', id: t }
  return { kind: 'text', text: t }
}

export function parseActivity(source: string): Activity {
  const activity: Activity = { actors: [], items: [], warnings: [] }
  const root: Ctx = { kind: 'root', body: activity.items }
  const stack: Ctx[] = [root]
  let lastDecision: DecisionItem | undefined
  let lastNoteHolder: { note?: Note } | undefined
  let sawStatement = false

  const top = () => stack[stack.length - 1]
  const warn = (line: number, message: string) => activity.warnings.push({ line, message })
  const attach = (holder: { note?: Note }, comment: string | undefined) => {
    if (comment) holder.note = parseNote(comment)
    lastNoteHolder = holder
  }

  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  for (let index = 0; index < lines.length; index++) {
    const lineNo = index + 1
    const trimmed = lines[index].trim()
    if (!trimmed) continue

    // Whole-line comment: title, section header, or a CiC note for the line above.
    if (trimmed.startsWith('#')) {
      const text = trimmed.replace(/^#+\s*/, '')
      if (NOTE_RE.test(text)) {
        if (lastNoteHolder) lastNoteHolder.note = parseNote(text)
        continue
      }
      const heading = cleanHeading(trimmed)
      if (!heading) continue
      if (!sawStatement && activity.title === undefined) {
        activity.title = heading
      } else {
        stack.length = 1
        root.body.push({ kind: 'section', title: heading, line: lineNo })
      }
      continue
    }

    const { body, comment } = splitComment(trimmed)

    // Loose-dialect branch: `-> guard -> target`.
    if (body.startsWith('->')) {
      const m = /^->\s*(.*)->\s*(.*)$/.exec(body)
      const guard = m ? m[1].trim() : ''
      const target = (m ? m[2] : body.slice(2)).trim()
      if (!lastDecision) {
        warn(lineNo, `「${body}」前面沒有 DECISION`)
        continue
      }
      if (!target) {
        warn(lineNo, `分支「${body}」沒有目標`)
        continue
      }
      lastDecision.refs.push({ guard, target: parseRefTarget(target), line: lineNo })
      continue
    }

    let head: string
    let rest: string
    if (body.startsWith('[')) {
      const close = body.indexOf(']')
      if (close < 0) {
        warn(lineNo, `少了「]」：${body}`)
        continue
      }
      head = body.slice(1, close).trim()
      rest = body.slice(close + 1)
    } else {
      const m = /^(\S+)(.*)$/.exec(body)
      head = m ? m[1] : body
      rest = m ? m[2] : ''
    }
    const colon = head.indexOf(':')
    const keyword = (colon < 0 ? head : head.slice(0, colon)).toUpperCase()
    const args = colon < 0 ? '' : head.slice(colon + 1).trim()

    if (!KEYWORDS.has(keyword)) {
      warn(lineNo, `看不懂這一行：${body}`)
      continue
    }
    sawStatement = true

    switch (keyword) {
      case 'ACTIVITY': {
        const name = rest.trim()
        if (name) activity.title = name
        break
      }
      case 'ACTOR': {
        const tail = parseTail(rest)
        const name = tail.label ?? tail.actor
        if (!name) {
          warn(lineNo, 'ACTOR 沒有名稱')
          break
        }
        const actor: Actor = { name: name.split(/\s+/)[0], binding: tail.binding, line: lineNo }
        activity.actors.push(actor)
        attach(actor, comment)
        break
      }
      case 'INITIAL':
      case 'FINAL':
        top().body.push({ kind: keyword === 'INITIAL' ? 'initial' : 'final', line: lineNo })
        break
      case 'STEP': {
        if (!args) {
          warn(lineNo, 'STEP 沒有編號')
          break
        }
        const tail = parseTail(rest)
        const step: StepItem = { kind: 'step', id: args, ...tail, line: lineNo }
        top().body.push(step)
        attach(step, comment)
        break
      }
      case 'DECISION': {
        if (!args) {
          warn(lineNo, 'DECISION 沒有編號')
          break
        }
        const decision: DecisionItem = {
          kind: 'decision',
          id: args,
          description: rest.trim() || undefined,
          branches: [],
          refs: [],
          line: lineNo
        }
        top().body.push(decision)
        stack.push({ kind: 'decision', item: decision, body: top().body })
        lastDecision = decision
        attach(decision, comment)
        break
      }
      case 'BRANCH': {
        const sep = args.indexOf(':')
        const id = sep < 0 ? args : args.slice(0, sep).trim()
        let guard = sep < 0 ? '' : args.slice(sep + 1).trim()
        let loopTarget: string | undefined
        const loop = /^(.*?)\s*->\s*(\S+)$/.exec(guard)
        if (loop) {
          guard = loop[1].trim()
          loopTarget = loop[2]
        }
        let at = stack.length - 1
        while (at > 0) {
          const c = stack[at]
          if ((c.kind === 'decision' && c.item.id === id) || (c.kind === 'branch' && c.decision.id === id)) break
          at--
        }
        let decision: DecisionItem
        if (at === 0) {
          warn(lineNo, `BRANCH:${id} 找不到對應的 DECISION:${id}，自動補上`)
          decision = { kind: 'decision', id, branches: [], refs: [], line: lineNo }
          top().body.push(decision)
          stack.push({ kind: 'decision', item: decision, body: top().body })
        } else {
          const c = stack[at]
          decision = c.kind === 'decision' ? c.item : (c as Extract<Ctx, { kind: 'branch' }>).decision
          // Keep the decision context, drop the previous branch (and anything nested in it).
          stack.length = c.kind === 'decision' ? at + 1 : at
        }
        const tail = parseTail(rest)
        const branch: Branch = {
          guard,
          loopTarget,
          actor: tail.actor,
          binding: tail.binding,
          body: [],
          line: lineNo
        }
        if (tail.label) branch.guard = branch.guard || tail.label
        decision.branches.push(branch)
        stack.push({ kind: 'branch', decision, body: branch.body })
        lastDecision = decision
        attach(branch, comment)
        break
      }
      case 'MERGE': {
        const at = findIndex(stack, (c) => c.kind === 'decision' && c.item.id === args)
        if (at < 0) warn(lineNo, `MERGE:${args} 找不到對應的 DECISION`)
        else stack.length = at
        break
      }
      case 'FORK': {
        if (!args) {
          warn(lineNo, 'FORK 沒有編號')
          break
        }
        const fork: ForkItem = { kind: 'fork', id: args, paths: [], line: lineNo }
        top().body.push(fork)
        stack.push({ kind: 'fork', item: fork, body: top().body })
        break
      }
      case 'PARALLEL': {
        let at = stack.length - 1
        while (at > 0) {
          const c = stack[at]
          if ((c.kind === 'fork' && c.item.id === args) || (c.kind === 'path' && c.fork.id === args)) break
          at--
        }
        let fork: ForkItem
        if (at === 0) {
          warn(lineNo, `PARALLEL:${args} 找不到對應的 FORK:${args}，自動補上`)
          fork = { kind: 'fork', id: args, paths: [], line: lineNo }
          top().body.push(fork)
          stack.push({ kind: 'fork', item: fork, body: top().body })
        } else {
          const c = stack[at]
          fork = c.kind === 'fork' ? c.item : (c as Extract<Ctx, { kind: 'path' }>).fork
          stack.length = c.kind === 'fork' ? at + 1 : at
        }
        const tail = parseTail(rest)
        const path: ParallelPath = { actor: tail.actor, binding: tail.binding, body: [], line: lineNo }
        fork.paths.push(path)
        stack.push({ kind: 'path', fork, body: path.body })
        attach(path, comment)
        break
      }
      case 'JOIN': {
        const at = findIndex(stack, (c) => c.kind === 'fork' && c.item.id === args)
        if (at < 0) warn(lineNo, `JOIN:${args} 找不到對應的 FORK`)
        else stack.length = at
        break
      }
    }
  }
  return activity
}

function findIndex(stack: Ctx[], pred: (c: Ctx) => boolean): number {
  for (let i = stack.length - 1; i > 0; i--) if (pred(stack[i])) return i
  return -1
}
