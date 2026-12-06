import { parseActivity } from './parse'
import { ACTOR_COLORS, toMermaid, type Direction, type MermaidResult } from './to-mermaid'
import { start } from './sync'

// ─── Layout ────────────────────────────────────────────────────────────────
const actorStyle = document.createElement('style')
actorStyle.textContent = ACTOR_COLORS.map((c, i) => `.node.a${i} { --ac: ${c}; }`).join('\n')
document.head.append(actorStyle)
const style = document.createElement('style')
style.textContent = `
  html, body { margin: 0; height: 100%; overflow: hidden; }
  body {
    display: flex; flex-direction: column;
    font: 13px system-ui, sans-serif;
    color: var(--orca-foreground, #ddd); background: var(--orca-background, #1e1e1e);
  }
  .bar {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 6px 10px; border-bottom: 1px solid var(--orca-border, #444);
  }
  .title { font-weight: 600; margin-right: 8px; }
  .legend { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
  .chip {
    display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px;
    border-radius: 999px; border: 1px solid var(--c); font-size: 12px;
  }
  .chip::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  button {
    font: inherit; font-size: 12px; padding: 2px 10px; cursor: pointer;
    color: var(--orca-secondary-foreground, inherit);
    background: var(--orca-secondary, #2a2a2a);
    border: 1px solid var(--orca-border, #555); border-radius: var(--orca-radius, 4px);
  }
  button[aria-pressed="true"] { background: var(--orca-accent, #444); color: var(--orca-accent-foreground, inherit); }
  .main { flex: 1; display: flex; min-height: 0; }
  .viewport { flex: 1; position: relative; overflow: hidden; cursor: grab; }
  .viewport.dragging { cursor: grabbing; }
  .canvas { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  .canvas svg { display: block; max-width: none !important; }
  .source {
    flex: 1; margin: 0; padding: 12px; overflow: auto; white-space: pre;
    font: 12px ui-monospace, monospace; background: var(--orca-card, transparent);
  }
  .side {
    width: 280px; overflow: auto; padding: 8px 10px; font-size: 12px;
    border-left: 1px solid var(--orca-border, #444); background: var(--orca-card, transparent);
  }
  .side h3 { margin: 4px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--orca-muted-foreground, #999); }
  .side .item { margin: 0 0 8px; padding: 6px 8px; border-radius: var(--orca-radius, 4px); background: var(--orca-muted, #2a2a2a); }
  .side .where { font-weight: 600; }
  .side .cat { font-family: ui-monospace, monospace; color: var(--orca-primary, #6af); }
  .side .warn .cat { color: var(--orca-destructive, #f66); }
  .error {
    position: absolute; left: 10px; right: 10px; bottom: 10px; padding: 8px 10px; white-space: pre-wrap;
    border-radius: var(--orca-radius, 4px); font: 12px ui-monospace, monospace;
    background: var(--orca-destructive, #a33); color: var(--orca-destructive-foreground, #fff);
  }
  .empty { padding: 24px; color: var(--orca-muted-foreground, #999); }
  [hidden] { display: none !important; }

  /* ── Diagram. Unscoped on purpose: Mermaid measures labels in the page before laying out. ── */
  .ap-head { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11px; line-height: 18px; margin-bottom: 3px; }
  .ap-num {
    display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px;
    box-sizing: border-box; border-radius: 9px; font-weight: 700; font-size: 11px; color: #fff; background: var(--ac, #64748b);
  }
  .ap-actor { font-weight: 600; color: var(--ac, var(--orca-muted-foreground, #999)); }
  .ap-note { font-size: 11px; }
  .ap-title { display: block; font-size: 13px; line-height: 19px; font-weight: 500; }
  .ap-detail { display: block; font-size: 11px; line-height: 16px; opacity: .72; margin-top: 4px; }
  .ap-file { display: block; font-size: 10px; line-height: 14px; opacity: .55; margin-top: 4px; font-family: ui-monospace, monospace; }
  .ap-code { font-family: ui-monospace, monospace; font-weight: 700; }
  .canvas svg { font-family: system-ui, sans-serif !important; }
  .canvas svg .nodeLabel, .canvas svg .label { color: var(--orca-foreground, #ddd) !important; }
  .canvas svg .node rect, .canvas svg .node path, .canvas svg .node polygon, .canvas svg .node circle {
    fill: var(--orca-card, #222) !important; stroke: var(--orca-border, #555) !important; stroke-width: 1px !important;
  }
  .canvas svg .node.ac rect, .canvas svg .node.ac path {
    fill: color-mix(in srgb, var(--ac) 11%, var(--orca-card, #222)) !important;
    stroke: color-mix(in srgb, var(--ac) 65%, var(--orca-card, #222)) !important; stroke-width: 1.5px !important;
  }
  .canvas svg .node.decision polygon, .canvas svg .node.decision path {
    fill: color-mix(in srgb, #f59e0b 12%, var(--orca-card, #222)) !important; stroke: #d97706 !important; stroke-width: 1.5px !important;
  }
  .canvas svg .node.outcome-bad rect, .canvas svg .node.outcome-bad path {
    fill: color-mix(in srgb, #ef4444 10%, var(--orca-card, #222)) !important; stroke: color-mix(in srgb, #ef4444 55%, var(--orca-card, #222)) !important;
  }
  .canvas svg .node.outcome-bad .nodeLabel { color: color-mix(in srgb, #ef4444 70%, var(--orca-foreground, #ddd)) !important; }
  .canvas svg .node.outcome-ok rect, .canvas svg .node.outcome-ok path {
    fill: color-mix(in srgb, #10b981 10%, var(--orca-card, #222)) !important; stroke: color-mix(in srgb, #10b981 55%, var(--orca-card, #222)) !important;
  }
  .canvas svg .node.bar rect, .canvas svg .node.bar path { fill: var(--orca-muted-foreground, #888) !important; stroke: none !important; }
  .canvas svg .node.marker circle { fill: var(--orca-muted-foreground, #888) !important; stroke: none !important; }
  .canvas svg .node.marker .nodeLabel { color: var(--orca-background, #111) !important; font-size: 11px; }
  .canvas svg .node.missing rect, .canvas svg .node.missing path { stroke: #ef4444 !important; stroke-dasharray: 4 3; }
  .canvas svg .flowchart-link, .canvas svg .edgePath path { stroke: color-mix(in srgb, var(--orca-muted-foreground, #888) 80%, transparent) !important; stroke-width: 1.4px !important; }
  .canvas svg marker path { fill: var(--orca-muted-foreground, #888) !important; stroke: none !important; }
  .canvas svg .edgeLabel, .canvas svg .edgeLabel p, .canvas svg .edgeLabel span, .canvas svg .labelBkg {
    background: var(--orca-background, #111) !important; background-color: var(--orca-background, #111) !important;
    color: var(--orca-muted-foreground, #aaa) !important; font-size: 11.5px; line-height: 15px;
  }
  .canvas svg .edgeLabel rect { fill: var(--orca-background, #111) !important; opacity: 1 !important; }
  .canvas svg .cluster rect {
    fill: color-mix(in srgb, var(--orca-foreground, #ddd) 3%, transparent) !important;
    stroke: var(--orca-border, #444) !important; stroke-width: 1px !important; rx: 12px; ry: 12px;
  }
  .canvas svg .cluster .nodeLabel, .canvas svg .cluster-label .nodeLabel { color: var(--orca-muted-foreground, #999) !important; font-weight: 600; font-size: 12px; }
`
document.head.append(style)

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}

const bar = el('div', 'bar')
const title = el('span', 'title')
const legend = el('div', 'legend')
const btnFit = el('button', undefined, '適應視窗')
const btnDir = el('button', undefined, '橫向')
const btnDetails = el('button', undefined, '細節')
btnDetails.title = '顯示每個步驟括號內的補充說明與規格檔名'
const btnSource = el('button', undefined, 'Mermaid')
btnSource.title = '查看產生的 Mermaid 原始碼'
const btnSide = el('button', undefined, '便條紙')
bar.append(title, legend, btnFit, btnDir, btnDetails, btnSource, btnSide)

const main = el('div', 'main')
const viewport = el('div', 'viewport')
const canvas = el('div', 'canvas')
const errorBox = el('div', 'error')
errorBox.hidden = true
viewport.append(canvas, errorBox)
const source = el('pre', 'source')
source.hidden = true
const side = el('aside', 'side')
main.append(viewport, source, side)
canvas.append(el('div', 'empty', '繪製中…'))
document.body.append(bar, main)

// ─── Preferences (frame-local storage; the plugin asks for no capability) ───
const prefs = {
  get(key: string, fallback: string) {
    try {
      return localStorage.getItem(`activity-preview.${key}`) ?? fallback
    } catch {
      return fallback
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(`activity-preview.${key}`, value)
    } catch {
      /* storage unavailable: keep it for this session only */
    }
  }
}
let direction: Direction = prefs.get('direction', 'TD') === 'LR' ? 'LR' : 'TD'
let sideOpen = prefs.get('side', '1') === '1'
let details = prefs.get('details', '0') === '1'

// ─── Pan & zoom ────────────────────────────────────────────────────────────
let scale = 1
let tx = 0
let ty = 0
const applyTransform = () => {
  canvas.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
}
/** `whole`: the whole diagram in view. Otherwise (first open): fit the width, never above 100%,
 *  from the top, so a long flow opens readable and is panned down rather than shrunk to a speck. */
function fit(whole = true) {
  const svg = canvas.querySelector('svg')
  if (!svg) return
  const w = svg.getBoundingClientRect().width / scale
  const h = svg.getBoundingClientRect().height / scale
  const vw = viewport.clientWidth
  const vh = viewport.clientHeight
  if (!w || !h || !vw || !vh) return
  scale = whole ? Math.min((vw - 32) / w, (vh - 32) / h, 1.5) : Math.min((vw - 32) / w, 1)
  tx = (vw - w * scale) / 2
  ty = whole ? Math.max(16, (vh - h * scale) / 2) : 16
  applyTransform()
}
viewport.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    const rect = viewport.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const next = Math.min(4, Math.max(0.1, scale * Math.exp(-e.deltaY * 0.0015)))
    tx = px - ((px - tx) * next) / scale
    ty = py - ((py - ty) * next) / scale
    scale = next
    applyTransform()
  },
  { passive: false }
)
let drag: { x: number; y: number; tx: number; ty: number } | null = null
viewport.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return
  drag = { x: e.clientX, y: e.clientY, tx, ty }
  viewport.setPointerCapture(e.pointerId)
  viewport.classList.add('dragging')
})
viewport.addEventListener('pointermove', (e) => {
  if (!drag) return
  tx = drag.tx + e.clientX - drag.x
  ty = drag.ty + e.clientY - drag.y
  applyTransform()
})
const endDrag = () => {
  drag = null
  viewport.classList.remove('dragging')
}
viewport.addEventListener('pointerup', endDrag)
viewport.addEventListener('pointercancel', endDrag)
viewport.addEventListener('dblclick', () => fit())

// ─── Mermaid ───────────────────────────────────────────────────────────────
let elkReady = false
let mermaidLoading: Promise<MermaidApi> | undefined
/** Mermaid (a classic script that sets globalThis.mermaid) plus the ELK layout, which lines the main
 *  path up straight and routes edges at right angles. Without ELK it falls back to Mermaid's dagre. */
function loadMermaid(): Promise<MermaidApi> {
  mermaidLoading ??= new Promise<MermaidApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = new URL('../vendor/mermaid.min.js', import.meta.url).href
    script.onload = () => (globalThis.mermaid ? resolve(globalThis.mermaid) : reject(new Error('mermaid did not load')))
    script.onerror = () => reject(new Error('could not load vendor/mermaid.min.js'))
    document.head.append(script)
  }).then(async (m) => {
    try {
      const elk = (await import(new URL('../vendor/elk/mermaid-layout-elk.esm.min.mjs', import.meta.url).href)) as { default: unknown }
      m.registerLayoutLoaders(elk.default)
      elkReady = true
    } catch (err) {
      console.warn('activity-preview: ELK layout unavailable, using dagre', err)
    }
    return m
  })
  return mermaidLoading
}

const isDark = () => document.documentElement.classList.contains('dark')
let configuredDark: boolean | null = null
function configure(m: MermaidApi) {
  const dark = isDark()
  if (configuredDark === dark) return
  configuredDark = dark
  m.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'default',
    layout: elkReady ? 'elk' : 'dagre',
    fontFamily: 'system-ui, sans-serif',
    themeVariables: { background: 'transparent', fontSize: '13px', fontFamily: 'system-ui, sans-serif' },
    flowchart: { htmlLabels: true, curve: 'rounded', wrappingWidth: 220, padding: 12, nodeSpacing: 32, rankSpacing: 34, diagramPadding: 12 },
    elk: { nodePlacementStrategy: 'BRANDES_KOEPF', mergeEdges: false, considerModelOrder: 'NODES_AND_EDGES', cycleBreakingStrategy: 'GREEDY_MODEL_ORDER' }
  })
}

// ─── Render ────────────────────────────────────────────────────────────────
let text = ''
let renderSeq = 0
let firstRender = true

function renderSide(result: MermaidResult) {
  side.replaceChildren()
  const add = (heading: string, rows: { where: string; cat: string; text: string; warn?: boolean }[]) => {
    if (!rows.length) return
    side.append(el('h3', undefined, `${heading}（${rows.length}）`))
    for (const r of rows) {
      const item = el('div', r.warn ? 'item warn' : 'item')
      const head = el('div')
      head.append(el('span', 'where', r.where), document.createTextNode(' '), el('span', 'cat', r.cat))
      item.append(head, el('div', undefined, r.text))
      side.append(item)
    }
  }
  add(
    '便條紙',
    result.notes.map((n) => ({ where: n.where, cat: n.category, text: n.text }))
  )
  add(
    '解析警告',
    result.warnings.map((w) => ({ where: `第 ${w.line} 行`, cat: 'WARN', text: w.message, warn: true }))
  )
  if (!side.childElementCount) side.append(el('div', 'empty', '沒有便條紙或警告。'))
  btnSide.textContent = `便條紙 ${result.notes.length + result.warnings.length || ''}`.trim()
}

function renderLegend(result: MermaidResult, activityTitle: string | undefined) {
  title.textContent = activityTitle ?? 'Activity'
  legend.replaceChildren()
  for (const [name, i] of result.actorClasses) {
    const chip = el('span', 'chip', name)
    chip.style.setProperty('--c', ACTOR_COLORS[i])
    legend.append(chip)
  }
}

async function render() {
  const seq = ++renderSeq
  const activity = parseActivity(text)
  const result = toMermaid(activity, { direction, details })
  renderLegend(result, activity.title)
  renderSide(result)
  source.textContent = result.code
  if (!activity.items.length) {
    canvas.replaceChildren(el('div', 'empty', '這個檔案還沒有任何 STEP。'))
    errorBox.hidden = true
    return
  }
  try {
    const m = await loadMermaid()
    configure(m)
    const { svg } = await m.render(`activity-${seq}`, result.code)
    if (seq !== renderSeq) return
    canvas.innerHTML = svg
    // Mermaid sizes the SVG to "100%" of its container; give it its natural size so pan & zoom
    // (not the container) decide how big it is drawn.
    const svgEl = canvas.querySelector('svg')
    const box = svgEl?.viewBox.baseVal
    if (svgEl && box && box.width && box.height) {
      svgEl.setAttribute('width', String(box.width))
      svgEl.setAttribute('height', String(box.height))
      svgEl.style.maxWidth = 'none'
    }
    for (const node of canvas.querySelectorAll('g.node')) {
      if ([...node.classList].some((c) => /^a[0-9]+$/.test(c))) node.classList.add('ac')
    }
    errorBox.hidden = true
    if (firstRender) {
      firstRender = false
      fit(false)
    }
  } catch (err) {
    if (seq !== renderSeq) return
    // Keep the last good diagram on screen and say what broke.
    errorBox.textContent = `無法繪製流程圖：${err instanceof Error ? err.message : String(err)}`
    errorBox.hidden = false
    console.warn('activity-preview render failed', err)
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
function scheduleRender() {
  clearTimeout(timer)
  timer = setTimeout(() => void render(), 150)
}

// ─── Controls ──────────────────────────────────────────────────────────────
function syncButtons() {
  btnDir.textContent = direction === 'TD' ? '橫向' : '直向'
  btnSource.setAttribute('aria-pressed', String(!source.hidden))
  btnDetails.setAttribute('aria-pressed', String(details))
  btnSide.setAttribute('aria-pressed', String(sideOpen))
  side.hidden = !sideOpen
}
btnFit.addEventListener('click', () => fit())
btnDir.addEventListener('click', () => {
  direction = direction === 'TD' ? 'LR' : 'TD'
  prefs.set('direction', direction)
  firstRender = true
  syncButtons()
  void render()
})
btnDetails.addEventListener('click', () => {
  details = !details
  prefs.set('details', details ? '1' : '0')
  syncButtons()
  void render()
})
btnSource.addEventListener('click', () => {
  source.hidden = !source.hidden
  viewport.hidden = !source.hidden
  syncButtons()
  if (source.hidden) fit(false)
})
btnSide.addEventListener('click', () => {
  sideOpen = !sideOpen
  prefs.set('side', sideOpen ? '1' : '0')
  syncButtons()
})
syncButtons()

// ─── Wire to Orca ──────────────────────────────────────────────────────────
const doc = await start()
text = doc.value
void render()
doc.onReplace((value) => {
  text = value
  scheduleRender()
})
orca.on('theme', () => {
  configuredDark = null
  void render()
})
