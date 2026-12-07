// ▶ The player: walks the drawn diagram scene by scene (tour.ts), lighting nodes and edges, moving
// the camera, showing a caption and reading it aloud.
import { ACTOR_COLORS } from '../to-mermaid'
import { buildTour, type Narration, type Scene } from '../tour'
import { button, el, separator, setPressed } from './dom'
import type { Flow } from './flow'
import type { Prefs } from './prefs'
import type { Viewport } from './viewport'
import type { Voice } from './voice'

const SPEEDS = [1, 1.5, 0.75]
const PLAY_LABEL = '▶ 播放'

export interface PlayerDeps {
  canvas: HTMLElement
  viewport: HTMLElement
  view: Viewport
  voice: Voice
  prefs: Prefs
  flow: Flow
  /** The toolbar's play/stop button. */
  trigger: HTMLButtonElement
  /** Plain-language lines to use instead of the generated captions, if any. */
  narration(): Narration | undefined
  /** Buttons that belong in the player's bar (narration), after the voice buttons. */
  extraControls: HTMLElement[]
  /** About to start: the editor clears the way (closes the cartoon, the source view). */
  onStart(): void
}

export interface Player {
  readonly root: HTMLElement
  active(): boolean
  speed(): number
  play(): void
  stop(): void
  pause(): void
  /** The scenes again (the file or the narration changed), staying at the same place. */
  rebuild(): void
  /** The scene on screen again from its start (now with the voice). */
  replay(): void
  setStatus(text: string, error?: boolean): void
  /** Shows something in place of the status line (a voice notice). */
  showNotice(node: Node): void
  /** Clears the status line if it shows a notice. */
  clearNotice(): void
  /** Handles a key while playing; answers whether it was the player's. */
  key(e: KeyboardEvent): boolean
}

interface Tour {
  scenes: Scene[]
  index: number
  playing: boolean
  timer?: ReturnType<typeof setTimeout>
}

export function createPlayer(d: PlayerDeps): Player {
  const { canvas, view, voice, prefs } = d
  const speaker = voice.speaker
  const saved = Number(prefs.get('speed', '1'))
  let speed = SPEEDS.includes(saved) ? saved : 1
  speaker.rate = speed
  let tour: Tour | undefined

  // ─── DOM ───
  const root = el('div', 'player')
  root.hidden = true
  const caption = el('div', 'caption')
  const who = el('span', 'who')
  const line = el('span', 'line')
  caption.append(who, line)
  const btnPrev = button('⏮', '上一幕（←）')
  const btnPause = button('⏸', '暫停 / 繼續（空白鍵）')
  const btnNext = button('⏭', '下一幕（→）')
  const track = el('div', 'track')
  const fill = el('div', 'fill')
  track.append(fill)
  const count = el('span', 'count')
  const btnSpeed = button(`${speed}×`, '播放速度')
  const btnStop = button('✕', '結束播放（Esc）')
  const status = el('div', 'status')
  const controls = el('div', 'controls')
  controls.append(
    btnPrev, btnPause, btnNext, track, count, btnSpeed, separator(),
    voice.toggleButton(), voice.nameButton(), ...d.extraControls, separator(), btnStop
  )
  root.append(caption, controls, status)

  const nodeEl = (id: string) => canvas.querySelector<SVGGElement>(`g.node[id*="-flowchart-${id}-"]`)
  const edgeEls = (key: string) => canvas.querySelectorAll<SVGElement>(`[data-id="${key}"]`)
  const each = (selector: string, f: (n: Element) => void) => canvas.querySelectorAll(selector).forEach(f)
  const scenes = () => buildTour(d.flow.graph!, { title: d.flow.title, narration: d.narration() })

  function setStatus(text: string, error = false) {
    status.textContent = text
    status.classList.toggle('err', error)
  }

  /** Time to read the line, then a beat to look at the diagram. */
  const duration = (scene: Scene) => Math.max(2600, Math.min(9000, 1600 + [...scene.caption].length * 120)) / speed

  function show(i: number, animate = true) {
    if (!tour) return
    tour.index = Math.max(0, Math.min(i, tour.scenes.length - 1))
    const scene = tour.scenes[tour.index]
    // Light this scene; what came before stays half lit as a trail.
    each('.lit, .seen', (n) => n.classList.remove('lit', 'seen'))
    for (const s of tour.scenes.slice(0, tour.index)) {
      for (const id of s.focus) nodeEl(id)?.classList.add('seen')
      for (const key of s.edges) edgeEls(key).forEach((n) => n.classList.add('seen'))
    }
    if (!scene.focus.length) each('g.node, .flowchart-link, .edgeLabel .label', (n) => n.classList.add('lit'))
    each('g.cluster', (c) => c.classList.add('seen'))
    for (const id of scene.focus) nodeEl(id)?.classList.add('lit')
    for (const key of scene.edges) edgeEls(key).forEach((n) => n.classList.add('lit'))

    root.dataset.tone = scene.tone
    line.textContent = scene.caption
    who.hidden = !scene.speaker
    if (scene.speaker) {
      who.textContent = scene.speaker
      const c = d.flow.actors.get(scene.speaker)
      who.style.setProperty('--ac', c === undefined ? '#64748b' : ACTOR_COLORS[c])
    }
    count.textContent = `${tour.index + 1} / ${tour.scenes.length}`
    fill.style.width = `${((tour.index + 1) / tour.scenes.length) * 100}%`
    canvas.classList.toggle('anim', animate)
    const targets = scene.focus.map(nodeEl).filter((n): n is SVGGElement => !!n)
    view.frame(targets, root.hidden ? 0 : root.offsetHeight + 24)
    schedule()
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
    const current = () => tour === t && t.index === index && t.playing
    const advance = () => {
      if (!current()) return
      if (t.index >= t.scenes.length - 1) {
        t.playing = false
        schedule()
      } else show(t.index + 1)
    }
    if (!voice.isOn()) {
      t.timer = setTimeout(advance, duration(scene))
      return
    }
    const started = Date.now()
    void speaker.speak(scene.caption).then((heard) => {
      if (!current()) return
      voice.sync()
      // Heard: a short beat to look at the diagram. Not heard: the rest of the reading time.
      t.timer = setTimeout(advance, heard ? 650 / speed : Math.max(0, duration(scene) - (Date.now() - started)))
    })
    // Fetch the next lines while this one plays, so there is no gap between scenes.
    speaker.prefetch(t.scenes.slice(index + 1, index + 3).map((s) => s.caption))
  }

  function play() {
    if (!d.flow.graph || !canvas.querySelector('svg')) return
    d.onStart()
    tour = { scenes: scenes(), index: 0, playing: true }
    d.viewport.classList.add('touring')
    root.hidden = false
    setPressed(d.trigger, true)
    d.trigger.textContent = '■ 停止'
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
    d.viewport.classList.remove('touring')
    root.hidden = true
    setStatus('')
    each('.lit, .seen', (n) => n.classList.remove('lit', 'seen'))
    setPressed(d.trigger, false)
    d.trigger.textContent = PLAY_LABEL
    canvas.classList.add('anim')
    view.fit()
  }
  function rebuild() {
    if (!tour || !d.flow.graph) return
    tour.scenes = scenes()
    show(Math.min(tour.index, tour.scenes.length - 1), false)
  }
  function replay() {
    if (!tour) return
    tour.playing = true
    show(tour.index, false)
  }

  d.trigger.textContent = PLAY_LABEL
  d.trigger.addEventListener('click', () => (tour ? stop() : play()))
  btnStop.addEventListener('click', stop)
  btnPause.addEventListener('click', () => (tour?.playing ? pause() : resume()))
  btnPrev.addEventListener('click', () => tour && show(tour.index - 1))
  btnNext.addEventListener('click', () => tour && show(tour.index + 1))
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

  return {
    root,
    active: () => !!tour,
    speed: () => speed,
    play,
    stop,
    pause,
    rebuild,
    replay,
    setStatus,
    showNotice(node) {
      status.classList.remove('err')
      status.replaceChildren(node)
    },
    clearNotice() {
      if (status.querySelector('.voice-notice')) setStatus('')
    },
    key(e) {
      if (!tour) return false
      if (e.key === ' ') {
        e.preventDefault()
        if (tour.playing) pause()
        else resume()
      } else if (e.key === 'ArrowRight') show(tour.index + 1)
      else if (e.key === 'ArrowLeft') show(tour.index - 1)
      else if (e.key === 'Escape') stop()
      else return false
      return true
    }
  }
}
