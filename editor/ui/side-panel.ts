// The side panel: the file's sticky notes (CiC) and the parser's warnings.
import type { MermaidResult } from '../to-mermaid'
import { el } from './dom'

interface Row {
  where: string
  cat: string
  text: string
  warn?: boolean
}

export function createSidePanel() {
  const root = el('aside', 'side')

  /** Shows the notes and warnings of this render; answers how many there are. */
  function render(result: MermaidResult): number {
    root.replaceChildren()
    const add = (heading: string, rows: Row[]) => {
      if (!rows.length) return
      root.append(el('h3', undefined, `${heading}（${rows.length}）`))
      for (const r of rows) {
        const item = el('div', r.warn ? 'item warn' : 'item')
        const head = el('div')
        head.append(el('span', 'where', r.where), document.createTextNode(' '), el('span', 'cat', r.cat))
        item.append(head, el('div', undefined, r.text))
        root.append(item)
      }
    }
    add('便條紙', result.notes.map((n) => ({ where: n.where, cat: n.category, text: n.text })))
    add('解析警告', result.warnings.map((w) => ({ where: `第 ${w.line} 行`, cat: 'WARN', text: w.message, warn: true })))
    if (!root.childElementCount) root.append(el('div', 'empty', '沒有便條紙或警告。'))
    return result.notes.length + result.warnings.length
  }

  return { root, render }
}
