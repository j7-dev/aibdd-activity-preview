// The Activity Flow editor: puts the pieces together and decides which view is showing (the
// diagram, its Mermaid source, or the cartoon). Each piece lives in ui/; this file only wires them.
import { parseActivity } from './parse'
import { ACTOR_COLORS, toMermaid, type Direction, type MermaidResult } from './to-mermaid'
import { start } from './sync'
import { createAnimPanel } from './ui/anim-panel'
import { addStyle, button, el, setPressed } from './ui/dom'
import type { Flow } from './ui/flow'
import { createMermaid } from './ui/mermaid'
import { createNarration } from './ui/narration'
import { createPlayer } from './ui/player'
import { prefs } from './ui/prefs'
import { createSidePanel } from './ui/side-panel'
import { ACTOR_CSS, ANIM_CSS, EDITOR_CSS } from './ui/styles'
import { createViewport } from './ui/viewport'
import { createVoice } from './ui/voice'

addStyle(ACTOR_CSS)
addStyle(EDITOR_CSS)
addStyle(ANIM_CSS)

// ─── View settings ─────────────────────────────────────────────────────────
let direction: Direction = prefs.get('direction', 'TD') === 'LR' ? 'LR' : 'TD'
let sideOpen = prefs.flag('side', true)
let details = prefs.flag('details', false)
const flow: Flow = { actors: new Map() }

// ─── Toolbar and layout ────────────────────────────────────────────────────
const bar = el('div', 'bar')
const title = el('span', 'title')
const legend = el('div', 'legend')
const btnPlay = button('', '把流程當影片播放：依序點亮每個步驟（空白鍵暫停，←/→ 上一幕/下一幕，Esc 結束）')
const btnFit = button('適應視窗')
const btnDir = button('橫向')
const btnDetails = button('細節', '顯示每個步驟括號內的補充說明與規格檔名')
const btnSource = button('Mermaid', '查看產生的 Mermaid 原始碼')
const btnSide = button('便條紙')
const btnAnim = button('🎬 動畫', '把流程改編成給一般人看的解說動畫（角色、道具、對話與語音）')
bar.append(title, legend, btnPlay, btnAnim, btnFit, btnDir, btnDetails, btnSource, btnSide)

const main = el('div', 'main')
const viewport = el('div', 'viewport')
const canvas = el('div', 'canvas')
canvas.append(el('div', 'empty', '繪製中…'))
const errorBox = el('div', 'error')
errorBox.hidden = true
const source = el('pre', 'source')
source.hidden = true
const side = createSidePanel()

// ─── Pieces ────────────────────────────────────────────────────────────────
// Some pieces call back into ones made after them (through these closures, only once running).
const voice = createVoice(prefs, () => {
  clearVoiceNotice()
  player.rebuild()
})
const view = createViewport(viewport, canvas, {
  isControl: (target) => player.root.contains(target),
  onGrab: () => player.pause()
})
const narration = createNarration({
  flow,
  prefs,
  setStatus: (text, error) => player.setStatus(text, error),
  onChange: () => player.rebuild()
})
const player = createPlayer({
  canvas,
  viewport,
  view,
  voice,
  prefs,
  flow,
  trigger: btnPlay,
  narration: narration.lines,
  extraControls: narration.buttons,
  onStart: () => {
    if (anim.isOpen()) closeAnim()
    showSource(false)
  }
})
const anim = createAnimPanel({ flow, voice, speed: player.speed, onClose: closeAnim })
const mermaid = createMermaid(new URL('../vendor/', import.meta.url))

viewport.append(canvas, errorBox, player.root)
main.append(viewport, source, side.root, anim.root)
document.body.append(bar, main)

// ─── Which view is showing ─────────────────────────────────────────────────
function syncButtons() {
  btnDir.textContent = direction === 'TD' ? '橫向' : '直向'
  setPressed(btnSource, !source.hidden)
  setPressed(btnDetails, details)
  setPressed(btnSide, sideOpen)
  side.root.hidden = !sideOpen
}

function showSource(on: boolean) {
  if (on === !source.hidden) return
  if (on && anim.isOpen()) closeAnim()
  source.hidden = !on
  viewport.hidden = on
  syncButtons()
  if (!on) view.fit(false)
}

function openAnim() {
  player.stop()
  showSource(false)
  viewport.hidden = true
  side.root.hidden = true
  setPressed(btnAnim, true)
  btnAnim.textContent = '■ 關閉動畫'
  void anim.show()
}

function closeAnim() {
  anim.hide()
  viewport.hidden = false
  setPressed(btnAnim, false)
  btnAnim.textContent = '🎬 動畫'
  syncButtons()
}

// ─── Voice notices go wherever the voice is playing ───────────────────────
function clearVoiceNotice() {
  anim.voiceNote(null)
  player.clearNotice()
}

voice.speaker.onProblem = (problem) => {
  const notice = voice.notice(problem, {
    onAct: () => {
      clearVoiceNotice()
      if (anim.isOpen()) anim.replay()
      else player.replay()
    },
    onClose: clearVoiceNotice
  })
  if (anim.isOpen()) anim.voiceNote(notice)
  else if (player.active()) player.showNotice(notice)
}

// ─── Render ────────────────────────────────────────────────────────────────
let text = ''
let renderSeq = 0
let firstRender = true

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
  flow.actors = result.actorClasses
  const noteCount = side.render(result)
  btnSide.textContent = `便條紙 ${noteCount || ''}`.trim()
  source.textContent = result.code
  if (!activity.items.length) {
    canvas.replaceChildren(el('div', 'empty', '這個檔案還沒有任何 STEP。'))
    errorBox.hidden = true
    return
  }
  try {
    const svg = await mermaid.render(`activity-${seq}`, result.code)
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
    canvas.querySelectorAll('g.node').forEach((node) => {
      if (Array.from(node.classList).some((c) => /^a[0-9]+$/.test(c))) node.classList.add('ac')
    })
    errorBox.hidden = true
    flow.graph = result.graph
    flow.title = activity.title
    void narration.load()
    if (player.active()) {
      // The file changed under the player: rebuild the scenes and stay at the same place.
      player.rebuild()
    } else if (firstRender) {
      firstRender = false
      view.fit(false)
    }
  } catch (err) {
    if (seq !== renderSeq) return
    // Keep the last good diagram on screen and say what broke.
    errorBox.textContent = `無法繪製流程圖：${err instanceof Error ? err.message : String(err)}`
    errorBox.hidden = false
    console.warn('aibdd-activity-preview render failed', err)
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
function scheduleRender() {
  clearTimeout(timer)
  timer = setTimeout(() => void render(), 150)
}

// ─── Controls ──────────────────────────────────────────────────────────────
btnAnim.addEventListener('click', () => (anim.isOpen() ? closeAnim() : openAnim()))
btnFit.addEventListener('click', () => {
  canvas.classList.remove('anim')
  view.fit()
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
  prefs.setFlag('details', details)
  syncButtons()
  void render()
})
btnSource.addEventListener('click', () => showSource(source.hidden))
btnSide.addEventListener('click', () => {
  sideOpen = !sideOpen
  prefs.setFlag('side', sideOpen)
  syncButtons()
})
document.addEventListener('keydown', (e) => {
  if (anim.isOpen()) {
    if (e.key === 'Escape') closeAnim()
    else if (anim.key(e)) e.preventDefault()
    return
  }
  player.key(e)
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
  mermaid.themeChanged()
  void render()
})
