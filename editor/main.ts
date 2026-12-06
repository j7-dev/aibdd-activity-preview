import { parseActivity } from './parse'
import { ACTOR_COLORS, toMermaid, type Direction, type MermaidResult } from './to-mermaid'
import { start } from './sync'
import { buildTour, type Narration, type Scene } from './tour'
import { Speaker, VOICES, describeProblem, type VoiceProblem } from './speech'
import { Stage } from './stage'
import { isStoryRecord, storyPrompt, storyStorageKey, type StoryRecord } from './story'
import { isNarrationRecord, narrationPrompt, storageKey, type NarrationRecord } from './narrate'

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

  /* ── Playback ── */
  .canvas.anim { transition: transform .75s cubic-bezier(.45, 0, .2, 1); }
  .touring .canvas svg .node, .touring .canvas svg .edgeLabel .label, .touring .canvas svg .flowchart-link, .touring .canvas svg .cluster {
    transition: opacity .45s ease; opacity: .14;
  }
  .touring .canvas svg .seen { opacity: .5 !important; }
  .touring .canvas svg .lit { opacity: 1 !important; }
  .touring .canvas svg .node.lit rect, .touring .canvas svg .node.lit path, .touring .canvas svg .node.lit polygon, .touring .canvas svg .node.lit circle {
    stroke: var(--orca-primary, #6af) !important; stroke-width: 2.5px !important;
    filter: drop-shadow(0 0 10px color-mix(in srgb, var(--orca-primary, #6af) 55%, transparent));
  }
  .touring .canvas svg .flowchart-link.lit {
    stroke: var(--orca-primary, #6af) !important; stroke-width: 2.6px !important;
    stroke-dasharray: 7 5 !important; animation: ap-flow .6s linear infinite;
  }
  @keyframes ap-flow { to { stroke-dashoffset: -12; } }
  .player {
    position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%);
    width: min(760px, calc(100% - 32px)); box-sizing: border-box; padding: 12px 14px 10px;
    border-radius: 12px; border: 1px solid var(--orca-border, #444);
    background: color-mix(in srgb, var(--orca-card, #222) 94%, transparent);
    box-shadow: 0 10px 30px rgba(0, 0, 0, .28); backdrop-filter: blur(6px); cursor: default;
  }
  .caption { display: flex; align-items: flex-start; gap: 10px; min-height: 44px; font-size: 17px; line-height: 1.5; font-weight: 500; }
  .caption .who {
    flex: none; margin-top: 2px; padding: 1px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
    color: #fff; background: var(--ac, #64748b); line-height: 22px;
  }
  .caption .line { flex: 1; }
  .player[data-tone="bad"] .line { color: color-mix(in srgb, #ef4444 75%, var(--orca-foreground, #ddd)); }
  .player[data-tone="ok"] .line { color: color-mix(in srgb, #10b981 75%, var(--orca-foreground, #ddd)); }
  .player[data-tone="choice"] .line { color: color-mix(in srgb, #f59e0b 70%, var(--orca-foreground, #ddd)); }
  .player[data-tone="intro"] .line, .player[data-tone="branch"] .line, .player[data-tone="end"] .line { color: var(--orca-muted-foreground, #aaa); }
  .controls { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
  .controls button { min-width: 30px; }
  .track { flex: 1; height: 6px; border-radius: 3px; background: var(--orca-muted, #333); cursor: pointer; position: relative; overflow: hidden; }
  .track .fill { position: absolute; inset: 0 auto 0 0; background: var(--orca-primary, #6af); border-radius: 3px; transition: width .3s; }
  .controls .sep { width: 1px; align-self: stretch; margin: 2px 4px; background: var(--orca-border, #444); }
  .status { font-size: 11.5px; color: var(--orca-muted-foreground, #999); margin-top: 6px; min-height: 0; }
  .status:empty { display: none; }
  .status.err { color: var(--orca-destructive, #f66); }
  .voice-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 6px 10px; border-radius: 8px; font-size: 12.5px; line-height: 1.5;
    color: var(--orca-foreground, #ddd); background: color-mix(in srgb, #f59e0b 14%, transparent); border: 1px solid color-mix(in srgb, #f59e0b 45%, transparent); }
  .voice-notice .msg { flex: 1 1 260px; }
  .voice-notice button { font-size: 12px; padding: 2px 10px; }
  .voice-notice button.primary { font-weight: 700; }
  .voice-notice button.close { padding: 2px 6px; opacity: .7; }
  .count { font-size: 11.5px; color: var(--orca-muted-foreground, #999); min-width: 52px; text-align: right; font-variant-numeric: tabular-nums; }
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
const btnPlay = el('button', undefined, '▶ 播放')
btnPlay.title = '把流程當影片播放：依序點亮每個步驟（空白鍵暫停，←/→ 上一幕/下一幕，Esc 結束）'
const btnFit = el('button', undefined, '適應視窗')
const btnDir = el('button', undefined, '橫向')
const btnDetails = el('button', undefined, '細節')
btnDetails.title = '顯示每個步驟括號內的補充說明與規格檔名'
const btnSource = el('button', undefined, 'Mermaid')
btnSource.title = '查看產生的 Mermaid 原始碼'
const btnSide = el('button', undefined, '便條紙')
const btnAnim = el('button', undefined, '🎬 動畫')
btnAnim.title = '把流程改編成給一般人看的解說動畫（角色、道具、對話與語音）'
bar.append(title, legend, btnPlay, btnAnim, btnFit, btnDir, btnDetails, btnSource, btnSide)

const main = el('div', 'main')
const viewport = el('div', 'viewport')
const canvas = el('div', 'canvas')
const errorBox = el('div', 'error')
errorBox.hidden = true
const player = el('div', 'player')
player.hidden = true
const caption = el('div', 'caption')
const who = el('span', 'who')
const line = el('span', 'line')
caption.append(who, line)
const controls = el('div', 'controls')
const btnPrev = el('button', undefined, '⏮')
btnPrev.title = '上一幕（←）'
const btnPause = el('button', undefined, '⏸')
btnPause.title = '暫停 / 繼續（空白鍵）'
const btnNext = el('button', undefined, '⏭')
btnNext.title = '下一幕（→）'
const track = el('div', 'track')
const fill = el('div', 'fill')
track.append(fill)
const count = el('span', 'count')
const btnSpeed = el('button', undefined, '1×')
btnSpeed.title = '播放速度'
const btnStop = el('button', undefined, '✕')
btnStop.title = '結束播放（Esc）'
const btnNarrate = el('button', undefined, '✨ 白話旁白')
const btnRegen = el('button', undefined, '↻')
btnRegen.title = '重新生成白話旁白'
btnRegen.hidden = true
const status = el('div', 'status')
const btnVoice = el('button', undefined, '🔊')
const btnVoiceName = el('button')
btnVoiceName.title = '換一個聲音'
controls.append(btnPrev, btnPause, btnNext, track, count, btnSpeed, el('span', 'sep'), btnVoice, btnVoiceName, btnNarrate, btnRegen, el('span', 'sep'), btnStop)
player.append(caption, controls, status)
viewport.append(canvas, errorBox, player)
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
      return localStorage.getItem(`aibdd-activity-preview.${key}`) ?? fallback
    } catch {
      return fallback
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(`aibdd-activity-preview.${key}`, value)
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
    canvas.classList.remove('anim')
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
  if (e.button !== 0 || player.contains(e.target as Node)) return
  if (tour) pause()
  canvas.classList.remove('anim')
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
viewport.addEventListener('dblclick', (e) => {
  if (player.contains(e.target as Node)) return
  canvas.classList.remove('anim')
  fit()
})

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
      console.warn('aibdd-activity-preview: ELK layout unavailable, using dagre', err)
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
  activityActors = result.actorClasses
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
    graph = result.graph
    activityTitle = activity.title
    void loadNarration()
    if (tour) {
      // The file changed under the player: rebuild the scenes and stay at the same place.
      tour.scenes = buildTour(graph, { title: activityTitle, narration: activeNarration() })
      show(Math.min(tour.index, tour.scenes.length - 1), false)
    } else if (firstRender) {
      firstRender = false
      fit(false)
    }
  } catch (err) {
    if (seq !== renderSeq) return
    // Keep the last good diagram on screen and say what broke.
    errorBox.textContent = `無法繪製流程圖：${err instanceof Error ? err.message : String(err)}`
    errorBox.hidden = false
    console.warn('aibdd-activity-preview render failed', err)
  }
}

// ─── Playback ──────────────────────────────────────────────────────────────
let graph: MermaidResult['graph'] | undefined
let activityTitle: string | undefined
let activityActors = new Map<string, number>()
/** Plain-language lines that replace the generated captions, when there are some for this text. */
let narration: Narration | undefined
let tour: { scenes: Scene[]; index: number; playing: boolean; timer?: ReturnType<typeof setTimeout> } | undefined
const SPEEDS = [1, 1.5, 0.75]
let speed = SPEEDS.includes(Number(prefs.get('speed', '1'))) ? Number(prefs.get('speed', '1')) : 1

const nodeEl = (id: string) => canvas.querySelector<SVGGElement>(`g.node[id*="-flowchart-${id}-"]`)
const edgeEls = (key: string) => canvas.querySelectorAll<SVGElement>(`[data-id="${key}"]`)

/** Frames the given nodes (or the whole diagram) above the caption box, animating the move. */
function frame(ids: string[]) {
  const svg = canvas.querySelector('svg')
  if (!svg) return
  const els = ids.map(nodeEl).filter((n): n is SVGGElement => !!n)
  const vw = viewport.clientWidth
  const vh = viewport.clientHeight - (player.hidden ? 0 : player.offsetHeight + 24)
  // Measure against the transform as drawn right now: the previous move may still be animating.
  const base = canvas.getBoundingClientRect()
  const drawn = new DOMMatrix(getComputedStyle(canvas).transform).a || scale
  let box: { x: number; y: number; w: number; h: number }
  if (els.length) {
    const rects = els.map((n) => n.getBoundingClientRect())
    const x1 = Math.min(...rects.map((r) => r.left))
    const y1 = Math.min(...rects.map((r) => r.top))
    const x2 = Math.max(...rects.map((r) => r.right))
    const y2 = Math.max(...rects.map((r) => r.bottom))
    box = { x: (x1 - base.left) / drawn, y: (y1 - base.top) / drawn, w: (x2 - x1) / drawn, h: (y2 - y1) / drawn }
  } else {
    const r = svg.getBoundingClientRect()
    box = { x: 0, y: 0, w: r.width / drawn, h: r.height / drawn }
  }
  if (!box.w || !box.h || vw <= 0 || vh <= 0) return
  const room = els.length ? 0.62 : 0.94
  scale = Math.max(0.2, Math.min((vw * room) / box.w, (vh * room) / box.h, els.length ? 1.35 : 1.2))
  tx = vw / 2 - (box.x + box.w / 2) * scale
  ty = Math.max(8, vh / 2) - (box.y + box.h / 2) * scale
  applyTransform()
}

function show(i: number, animate = true) {
  if (!tour) return
  tour.index = Math.max(0, Math.min(i, tour.scenes.length - 1))
  const scene = tour.scenes[tour.index]
  // Light this scene; what came before stays half lit as a trail.
  for (const n of canvas.querySelectorAll('.lit, .seen')) n.classList.remove('lit', 'seen')
  for (const s of tour.scenes.slice(0, tour.index)) {
    for (const id of s.focus) nodeEl(id)?.classList.add('seen')
    for (const key of s.edges) edgeEls(key).forEach((n) => n.classList.add('seen'))
  }
  if (!scene.focus.length) for (const n of canvas.querySelectorAll('g.node, .flowchart-link, .edgeLabel .label')) n.classList.add('lit')
  for (const c of canvas.querySelectorAll('g.cluster')) c.classList.add('seen')
  for (const id of scene.focus) nodeEl(id)?.classList.add('lit')
  for (const key of scene.edges) edgeEls(key).forEach((n) => n.classList.add('lit'))

  player.dataset.tone = scene.tone
  line.textContent = scene.caption
  who.hidden = !scene.speaker
  if (scene.speaker) {
    who.textContent = scene.speaker
    const c = activityActors.get(scene.speaker)
    who.style.setProperty('--ac', c === undefined ? '#64748b' : ACTOR_COLORS[c])
  }
  count.textContent = `${tour.index + 1} / ${tour.scenes.length}`
  fill.style.width = `${((tour.index + 1) / tour.scenes.length) * 100}%`
  canvas.classList.toggle('anim', animate)
  frame(scene.focus)
  schedule()
}

/** Time to read the line, then a beat to look at the diagram. */
const duration = (scene: Scene) => Math.max(2600, Math.min(9000, 1600 + [...scene.caption].length * 120)) / speed

// ─── Voice ──────────────────────────────────────────────────────────────
const speaker = new Speaker()
let voiceOn = prefs.get('voice', '1') === '1'
speaker.voice = VOICES.some((v) => v.id === prefs.get('voiceName', '')) ? prefs.get('voiceName', '') : VOICES[0].id
speaker.rate = speed

function syncVoiceUi() {
  btnVoice.textContent = voiceOn ? '🔊' : '🔇'
  btnVoice.title = voiceOn ? `關閉語音${speaker.engine ? `（${speaker.engine}）` : ''}` : '開啟語音：把字幕唸出來'
  btnVoice.setAttribute('aria-pressed', String(voiceOn))
  btnVoiceName.hidden = !voiceOn
  btnVoiceName.textContent = VOICES.find((v) => v.id === speaker.voice)?.label ?? '聲音'
}

/** Moves on after the scene: when its line has been spoken, or after reading time without voice. */
function schedule() {
  if (!tour) return
  clearTimeout(tour.timer)
  speaker.stop()
  const atEnd = tour.index >= tour.scenes.length - 1
  btnPause.textContent = tour.playing ? '⏸' : atEnd ? '↻' : '▶'
  if (!tour.playing) return
  const t = tour
  const index = t.index
  const scene = t.scenes[index]
  const advance = () => {
    if (tour !== t || t.index !== index || !t.playing) return
    if (t.index >= t.scenes.length - 1) {
      t.playing = false
      schedule()
    } else show(t.index + 1)
  }
  if (!voiceOn) {
    t.timer = setTimeout(advance, duration(scene))
    return
  }
  const started = Date.now()
  void speaker.speak(scene.caption).then((heard) => {
    if (tour !== t || t.index !== index || !t.playing) return
    syncVoiceUi()
    // Heard: a short beat to look at the diagram. Not heard: the rest of the reading time.
    t.timer = setTimeout(advance, heard ? 650 / speed : Math.max(0, duration(scene) - (Date.now() - started)))
  })
  // Fetch the next lines while this one plays, so there is no gap between scenes.
  speaker.prefetch(t.scenes.slice(index + 1, index + 3).map((s) => s.caption))
}

btnVoice.addEventListener('click', () => {
  voiceOn = !voiceOn
  prefs.set('voice', voiceOn ? '1' : '0')
  speaker.reset()
  clearVoiceNotice()
  syncVoiceUi()
  if (tour) show(tour.index, false)
})
btnVoiceName.addEventListener('click', () => {
  const i = VOICES.findIndex((v) => v.id === speaker.voice)
  speaker.voice = VOICES[(i + 1) % VOICES.length].id
  prefs.set('voiceName', speaker.voice)
  speaker.retry()
  clearVoiceNotice()
  syncVoiceUi()
  if (tour) show(tour.index, false)
})
syncVoiceUi()

function play() {
  if (!graph || !canvas.querySelector('svg')) return
  if (animOpen) closeAnim()
  if (!source.hidden) btnSource.click()
  tour = { scenes: buildTour(graph, { title: activityTitle, narration: activeNarration() }), index: 0, playing: true }
  viewport.classList.add('touring')
  player.hidden = false
  btnPlay.setAttribute('aria-pressed', 'true')
  btnPlay.textContent = '■ 停止'
  show(0)
}
function pause() {
  if (!tour) return
  tour.playing = false
  schedule()
}
function resume() {
  if (!tour) return
  tour.playing = true
  // At the end, play again from the start.
  show(tour.index >= tour.scenes.length - 1 ? 0 : tour.index)
}
function stop() {
  if (!tour) return
  clearTimeout(tour.timer)
  speaker.stop()
  tour = undefined
  viewport.classList.remove('touring')
  player.hidden = true
  setStatus('')
  for (const n of canvas.querySelectorAll('.lit, .seen')) n.classList.remove('lit', 'seen')
  btnPlay.setAttribute('aria-pressed', 'false')
  btnPlay.textContent = '▶ 播放'
  canvas.classList.add('anim')
  fit()
}
btnPlay.addEventListener('click', () => (tour ? stop() : play()))
btnStop.addEventListener('click', stop)
btnPause.addEventListener('click', () => (tour?.playing ? pause() : resume()))
btnPrev.addEventListener('click', () => tour && show(tour.index - 1))
btnNext.addEventListener('click', () => tour && show(tour.index + 1))
btnSpeed.textContent = `${speed}×`
btnSpeed.addEventListener('click', () => {
  speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
  prefs.set('speed', String(speed))
  btnSpeed.textContent = `${speed}×`
  speaker.rate = speed
  if (tour?.playing) show(tour.index, false)
})
track.addEventListener('click', (e) => {
  if (!tour) return
  const r = track.getBoundingClientRect()
  show(Math.floor(((e.clientX - r.left) / r.width) * tour.scenes.length))
})
document.addEventListener('keydown', (e) => {
  if (animOpen) {
    if (e.key === 'Escape') closeAnim()
    else if (stage.key(e)) e.preventDefault()
    return
  }
  if (!tour) return
  if (e.key === ' ') {
    e.preventDefault()
    if (tour.playing) pause()
    else resume()
  } else if (e.key === 'ArrowRight') show(tour.index + 1)
  else if (e.key === 'ArrowLeft') show(tour.index - 1)
  else if (e.key === 'Escape') stop()
})

// ─── 🎬 Animation: a storyboard written once by the person's LLM, acted out by stage.ts ───
const animView = el('div', 'anim-view')
animView.hidden = true
const animEmpty = el('div', 'anim-empty')
const animHeading = el('h2', undefined, '把這個流程變成解說動畫')
const animInfo = el('p', undefined, '會請你正在用的 Claude Code（Sonnet）或 Codex 當編劇，把流程改編成有角色、道具和對話的分鏡，大約 30–90 秒。每份流程只需要寫一次，之後重播不花 token。')
const btnWrite = el('button', 'primary', '🎬 編寫動畫劇本')
const animStatus = el('p', 'anim-status')
animEmpty.append(animHeading, animInfo, btnWrite, animStatus)
const stageStyle = document.createElement('style')
stageStyle.textContent = `
  .anim-view { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  .anim-empty { margin: auto; max-width: 520px; padding: 24px; text-align: center; }
  .anim-empty h2 { font-size: 20px; margin: 0 0 10px; }
  .anim-empty p { color: var(--orca-muted-foreground, #999); line-height: 1.6; }
  .anim-empty button.primary { font-size: 15px; padding: 8px 20px; margin-top: 6px; background: var(--orca-primary, #3b82f6); color: var(--orca-primary-foreground, #fff); border-color: transparent; }
  .anim-status.err { color: var(--orca-destructive, #f66); }
`
document.head.append(stageStyle)
const stage = new Stage({
  speaker,
  voiceOn: () => voiceOn,
  speed: () => speed,
  colorFor: (m, i) => (m.kind === 'system' ? '#3b82f6' : m.kind === 'service' ? '#8b5cf6' : m.kind === 'bot' ? '#f59e0b' : ACTOR_COLORS[i % ACTOR_COLORS.length]),
  stepLabel: (id) => {
    const n = graph?.nodes.get(id)
    if (!n) return undefined
    return n.kind === 'step' || n.kind === 'card' ? `步驟${n.stepId ? ` ${n.stepId}` : ''}：${n.text}` : `${n.kind === 'decision' ? '判斷' : '結果'}：${n.text}`
  }
})
const btnStageVoice = el('button')
const btnRewrite = el('button', undefined, '↻')
btnRewrite.title = '重新編寫動畫劇本'
const btnAnimClose = el('button', undefined, '✕')
btnAnimClose.title = '關閉動畫（Esc）'
const syncStageVoice = () => {
  btnStageVoice.textContent = voiceOn ? '🔊' : '🔇'
  btnStageVoice.title = voiceOn ? '關閉語音' : '開啟語音'
}
stage.extra.append(el('span', 'sep'), btnStageVoice, btnRewrite, el('span', 'sep'), btnAnimClose)
animView.append(animEmpty, stage.root)
main.append(animView)

let animOpen = false
let storyKey = ''
let writing = false

async function currentStory() {
  if (!graph) return undefined
  const p = storyPrompt(graph, activityTitle)
  return { ...p, key: await sha256(p.prompt) }
}

function showEmpty(status = '', error = false) {
  stage.stop()
  stage.root.hidden = true
  animEmpty.hidden = false
  btnWrite.disabled = writing
  btnWrite.textContent = writing ? '✨ 編劇中…' : '🎬 編寫動畫劇本'
  animStatus.textContent = status
  animStatus.classList.toggle('err', error)
}

function playStory(record: StoryRecord) {
  animEmpty.hidden = true
  stage.root.hidden = false
  stage.load(record.story)
  btnRewrite.title = `重新編寫動畫劇本（這份是 ${record.model}${record.tokens ? `，${record.tokens} tokens` : ''}）`
  syncStageVoice()
  stage.play(0)
}

async function openAnim() {
  if (tour) stop()
  if (!source.hidden) btnSource.click()
  animOpen = true
  viewport.hidden = true
  side.hidden = true
  animView.hidden = false
  btnAnim.setAttribute('aria-pressed', 'true')
  btnAnim.textContent = '■ 關閉動畫'
  const s = await currentStory()
  if (!s || !animOpen) return
  storyKey = s.key
  let saved: unknown
  try {
    saved = await orca.storage.get(storyStorageKey(s.key))
  } catch {
    saved = null
  }
  if (!animOpen) return
  if (isStoryRecord(saved)) playStory(saved)
  else showEmpty(writing ? '編劇中，寫好會自動開始播放…' : '')
}

function closeAnim() {
  animOpen = false
  stage.stop()
  animView.hidden = true
  viewport.hidden = false
  btnAnim.setAttribute('aria-pressed', 'false')
  btnAnim.textContent = '🎬 動畫'
  syncButtons()
}

/** Starts the scriptwriter and asks every few seconds until the storyboard is saved. */
async function writeStory(fresh: boolean) {
  const s = await currentStory()
  if (!s || writing) return
  storyKey = s.key
  writing = true
  const started = Date.now()
  showEmpty('編劇中：正在請你的 LLM 把流程改編成分鏡，大約 30–90 秒，寫好會自動開始播放…')
  let first = true
  for (;;) {
    let status: 'running' | 'done'
    try {
      ;({ status } = await orca.plugin.request('story.generate', { key: s.key, prompt: s.prompt, ids: s.ids, fresh: first && fresh }, { timeoutMs: 120_000 }))
    } catch (err) {
      writing = false
      const code = (err as { code?: string } | null)?.code
      if (animOpen && storyKey === s.key)
        showEmpty(
          code === 'unavailable' || code === 'unknown_method'
            ? '無法啟動這個 plugin 的 worker：請先在 Orca 核准它的權限。'
            : `編劇失敗：${err instanceof Error ? err.message : String(err)}。可以再按一次試試。`,
          true
        )
      return
    }
    first = false
    if (status === 'done') {
      writing = false
      const saved = await orca.storage.get(storyStorageKey(s.key)).catch(() => null)
      if (animOpen && storyKey === s.key) {
        if (isStoryRecord(saved)) playStory(saved)
        else showEmpty('劇本寫好了，但讀不到存檔，請再按一次。', true)
      }
      return
    }
    if (Date.now() - started > 9 * 60_000) {
      writing = false
      if (animOpen) showEmpty('編劇超過 9 分鐘還沒完成，請再試一次。', true)
      return
    }
    if (animOpen && storyKey === s.key) animStatus.textContent = `編劇中：已經 ${Math.round((Date.now() - started) / 1000)} 秒，寫好會自動開始播放…`
    await new Promise((r) => setTimeout(r, 4000))
  }
}

// Every click or key press in the editor unlocks the voice for whatever plays later.
document.addEventListener('pointerdown', () => speaker.unlock(), true)
document.addEventListener('keydown', () => speaker.unlock(), true)
/** A voice problem as a notice: what happened, and buttons that do something about it. */
function voiceNotice(problem: VoiceProblem): HTMLElement {
  const { text, actions } = describeProblem(problem)
  const box = el('div', 'voice-notice')
  box.setAttribute('role', 'status')
  box.append(el('span', 'msg', `${problem.kind === 'fallback' ? '🔈' : '🔇'} ${text}`))
  actions.forEach((a, i) => {
    const b = el('button', i === 0 ? 'primary' : undefined, a.label)
    b.addEventListener('click', () => {
      if (a.action === 'female') {
        speaker.voice = a.voice
        prefs.set('voiceName', a.voice)
        syncVoiceUi()
      }
      if (a.action !== 'resume') speaker.retry()
      clearVoiceNotice()
      replayScene()
    })
    box.append(b)
  })
  const close = el('button', 'close', '✕')
  close.title = '關閉提示'
  close.addEventListener('click', clearVoiceNotice)
  box.append(close)
  return box
}

function clearVoiceNotice() {
  stage.voiceNote(null)
  if (status.querySelector('.voice-notice')) setStatus('')
}

/** Plays the scene on screen again from its start, now with the voice. */
function replayScene() {
  if (animOpen) stage.resume()
  else if (tour) {
    tour.playing = true
    show(tour.index, false)
  }
}

speaker.onProblem = (problem) => {
  if (animOpen) stage.voiceNote(voiceNotice(problem))
  else if (tour) {
    status.classList.remove('err')
    status.replaceChildren(voiceNotice(problem))
  }
}
btnAnim.addEventListener('click', () => (animOpen ? closeAnim() : void openAnim()))
btnWrite.addEventListener('click', () => void writeStory(false))
btnRewrite.addEventListener('click', () => void writeStory(true))
btnAnimClose.addEventListener('click', closeAnim)
btnStageVoice.addEventListener('click', () => {
  voiceOn = !voiceOn
  prefs.set('voice', voiceOn ? '1' : '0')
  speaker.reset()
  syncStageVoice()
  syncVoiceUi()
  if (!voiceOn) speaker.stop()
})

// ─── Narration (plain-language lines written once by the person's own LLM CLI, via the worker) ───
let narrationKey = ''
let narrationRecord: NarrationRecord | undefined
let narrationOn = prefs.get('narrate', '1') === '1'
let generating = false
const activeNarration = (): Narration | undefined => (narrationOn ? narration : undefined)

async function sha256(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function currentPrompt() {
  return graph ? narrationPrompt(graph, activityTitle) : undefined
}

function syncNarrationUi() {
  const has = !!narrationRecord
  btnRegen.hidden = !has || generating
  btnNarrate.disabled = generating
  if (generating) btnNarrate.textContent = '✨ 生成中…'
  else btnNarrate.textContent = has ? '✨ 白話' : '✨ 白話旁白'
  btnNarrate.setAttribute('aria-pressed', String(has && narrationOn))
  btnNarrate.title = has
    ? `切換白話旁白 / 原文（${narrationRecord!.model}${narrationRecord!.tokens ? `，${narrationRecord!.tokens} tokens` : ''}）`
    : '用你正在用的 Claude Code 或 Codex 把步驟改寫成白話旁白（每個流程只需一次，結果會保存）'
}

function setStatus(text: string, error = false) {
  status.textContent = text
  status.classList.toggle('err', error)
}

/** Picks up narration saved for exactly this flow, if any. */
async function loadNarration() {
  const p = currentPrompt()
  if (!p) return
  const key = await sha256(p.prompt)
  if (key === narrationKey) return
  narrationKey = key
  narrationRecord = undefined
  narration = undefined
  try {
    const saved = await orca.storage.get(storageKey(key))
    if (key === narrationKey && isNarrationRecord(saved)) {
      narrationRecord = saved
      narration = saved.lines
    }
  } catch {
    /* no storage (browser client, or not granted): play with the generated captions */
  }
  syncNarrationUi()
  if (tour && graph) {
    tour.scenes = buildTour(graph, { title: activityTitle, narration: activeNarration() })
    show(Math.min(tour.index, tour.scenes.length - 1), false)
  }
}

async function generateNarration() {
  const p = currentPrompt()
  if (!p || generating) return
  const key = await sha256(p.prompt)
  generating = true
  syncNarrationUi()
  setStatus('正在請你的 LLM 寫白話旁白，通常 5–30 秒…')
  try {
    const record = await orca.plugin.request('narration.generate', { key, prompt: p.prompt, ids: p.ids }, { timeoutMs: 120_000 })
    if (key === narrationKey || !narrationKey) {
      narrationKey = key
      narrationRecord = record
      narration = record.lines
      narrationOn = true
      prefs.set('narrate', '1')
    }
    setStatus(`旁白已生成並保存（${record.model}${record.tokens ? `，用了 ${record.tokens} tokens` : ''}）。同一份流程下次播放不再花 token。`)
  } catch (err) {
    const code = (err as { code?: string } | null)?.code
    const message = err instanceof Error ? err.message : String(err)
    setStatus(
      code === 'unavailable' || code === 'unknown_method'
        ? '無法啟動這個 plugin 的 worker：請先在 Orca 核准它的權限，才能用 LLM 寫旁白。'
        : code === 'timeout'
          ? 'LLM 超過 2 分鐘沒有回覆，請再試一次。'
          : `旁白生成失敗：${message}`,
      true
    )
  } finally {
    generating = false
    syncNarrationUi()
    if (tour && graph) {
      tour.scenes = buildTour(graph, { title: activityTitle, narration: activeNarration() })
      show(tour.index, false)
    }
  }
}

btnNarrate.addEventListener('click', () => {
  if (!narrationRecord) return void generateNarration()
  narrationOn = !narrationOn
  prefs.set('narrate', narrationOn ? '1' : '0')
  syncNarrationUi()
  if (tour && graph) {
    tour.scenes = buildTour(graph, { title: activityTitle, narration: activeNarration() })
    show(tour.index, false)
  }
})
btnRegen.addEventListener('click', () => void generateNarration())
syncNarrationUi()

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
btnFit.addEventListener('click', () => {
  canvas.classList.remove('anim')
  fit()
})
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
  if (animOpen) closeAnim()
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
