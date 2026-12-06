// Acts a storyboard out: characters on a stage, props flying between them, screens and speech
// bubbles, one scene at a time, in step with the voice. Everything is drawn here (art.ts) and moved
// with the Web Animations API; the storyboard only says what happens, never how.
import { CHECK, CROSS, figure, prop } from './art'
import type { Speaker } from './speech'
import type { CastMember, Story, StoryAction, StoryScene } from './story'

const W = 960
const H = 470
const GROUND = 350
/** Characters are drawn this much larger than art.ts draws them. */
const SIZE = 1.3
/** Where things float above a character's head. */
const OVER = GROUND - 205
const NS = 'http://www.w3.org/2000/svg'

export interface StageHooks {
  speaker: Speaker
  voiceOn(): boolean
  speed(): number
  colorFor(member: CastMember, index: number): string
  /** "步驟 3：開啟登入頁" for a flow node id, shown in the corner of each scene. */
  stepLabel(id: string): string | undefined
}

const STYLE = `
  .stage-view { flex: 1; display: flex; flex-direction: column; min-height: 0; position: relative; }
  .stage-view svg.stage { flex: 1; min-height: 0; width: 100%; display: block; }
  .stage .floor { fill: color-mix(in srgb, var(--orca-foreground, #ddd) 5%, transparent); }
  .stage .sky { fill: color-mix(in srgb, var(--orca-primary, #6af) 6%, var(--orca-background, #111)); }
  .stage .name rect { fill: var(--orca-card, #222); stroke: var(--orca-border, #555); }
  .stage .name text { fill: var(--orca-foreground, #ddd); font: 600 15px system-ui, sans-serif; }
  .stage .chip rect { fill: var(--orca-background, #111); stroke: var(--orca-border, #555); }
  .stage .chip text { fill: var(--orca-foreground, #ddd); font: 600 13px system-ui, sans-serif; }
  .stage .fx-pop, .stage .body { transform-box: fill-box; transform-origin: 50% 100%; }
  .stage .spin { transform-box: fill-box; transform-origin: 50% 50%; }
  .stage .led { animation: st-blink 1.4s infinite; }
  @keyframes st-blink { 50% { opacity: .35; } }
  .st-screen, .st-bubble { font: 14px/1.45 system-ui, sans-serif; box-sizing: border-box; height: 100%; }
  .st-screen { border-radius: 12px; overflow: hidden; border: 2px solid var(--orca-border, #555); background: var(--orca-card, #222); color: var(--orca-foreground, #ddd); box-shadow: 0 8px 22px rgba(0,0,0,.25); }
  .st-screen .top { display: flex; align-items: center; gap: 5px; padding: 6px 9px; background: color-mix(in srgb, var(--orca-foreground, #ddd) 8%, transparent); font-weight: 700; font-size: 13px; }
  .st-screen .top i { width: 8px; height: 8px; border-radius: 50%; background: #f87171; display: inline-block; }
  .st-screen .top i + i { background: #fbbf24; } .st-screen .top i + i + i { background: #34d399; margin-right: 4px; }
  .st-screen .row { margin: 7px 10px; padding: 4px 8px; border-radius: 6px; background: color-mix(in srgb, var(--orca-foreground, #ddd) 7%, transparent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .st-bubble { display: flex; align-items: flex-end; justify-content: center; }
  .st-bubble span { position: relative; padding: 8px 13px; border-radius: 16px; background: #fff; color: #1f2937; font-weight: 600; border: 2px solid #1f2937; max-width: 100%; }
  .st-bubble span::after { content: ''; position: absolute; left: 50%; bottom: -10px; margin-left: -8px; border: 8px solid transparent; border-top-color: #1f2937; border-bottom: 0; }
  .stage-caption { padding: 10px 18px 6px; min-height: 58px; box-sizing: border-box; }
  .stage-caption .banner { display: inline-block; margin-bottom: 5px; padding: 1px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700; color: #78350f; background: #fde68a; }
  .stage-caption .line { font-size: 19px; line-height: 1.5; font-weight: 600; }
  .stage-caption .note { margin-top: 5px; }
  .stage-caption .note:empty { display: none; }
  .stage-caption .step { font-size: 11.5px; color: var(--orca-muted-foreground, #999); margin-top: 3px; }
  .stage-controls { display: flex; align-items: center; gap: 6px; padding: 6px 14px 10px; }
  .stage-overlay { position: absolute; inset: 0 0 auto 0; height: calc(100% - 120px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; pointer-events: none; text-align: center; padding: 0 24px; }
  .stage-overlay h2 { margin: 0; font-size: 30px; }
  .stage-overlay p { margin: 0; color: var(--orca-muted-foreground, #999); font-size: 14px; }
`

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))
const textWidth = (t: string, size: number) => [...t].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? size : size * 0.58), 0)

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, html = ''): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  if (html) e.innerHTML = html
  return e
}

function chip(text: string, size = 13): SVGGElement {
  const w = textWidth(text, size) + 18
  const g = svgEl('g', { class: 'chip' })
  g.append(svgEl('rect', { x: -w / 2, y: -12, width: w, height: 24, rx: 12, 'stroke-width': 1.5 }))
  const t = svgEl('text', { 'text-anchor': 'middle', y: 5 })
  t.textContent = text
  g.append(t)
  return g
}

/** Plain text into an element, never markup: the storyboard comes from a model. */
function html(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

interface Actor {
  member: CastMember
  x: number
  node: SVGGElement
  body: SVGGElement
  shown: boolean
}

export class Stage {
  readonly root = html('div', 'stage-view')
  /** Buttons the editor adds (voice, rewrite, close) go here. */
  readonly extra = html('span', '')
  private svg = svgEl('svg', { class: 'stage', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet' })
  private castLayer = svgEl('g')
  private fx = svgEl('g')
  private overlay = html('div', 'stage-overlay')
  private banner = html('span', 'banner')
  private line = html('div', 'line')
  private stepTag = html('div', 'step')
  private note = html('div', 'note')
  private btnPrev = html('button', '', '⏮') as HTMLButtonElement
  private btnPause = html('button', '', '⏸') as HTMLButtonElement
  private btnNext = html('button', '', '⏭') as HTMLButtonElement
  private track = html('div', 'track')
  private fill = html('div', 'fill')
  private count = html('span', 'count')
  private actors = new Map<string, Actor>()
  /** What floats over each character (bubble, thinking icon, badge): one at a time. */
  private over = new Map<string, SVGGElement>()
  private story: Story | undefined
  private index = 0
  private playing = false
  private seq = 0

  constructor(private hooks: StageHooks) {
    const style = document.createElement('style')
    style.textContent = STYLE
    document.head.append(style)
    this.svg.append(
      svgEl('rect', { class: 'sky', x: 0, y: 0, width: W, height: H }),
      svgEl('rect', { class: 'floor', x: 0, y: GROUND, width: W, height: H - GROUND }),
      this.castLayer,
      this.fx
    )
    const caption = html('div', 'stage-caption')
    caption.append(this.banner, this.line, this.stepTag, this.note)
    this.track.append(this.fill)
    const controls = html('div', 'stage-controls')
    this.btnPrev.title = '上一幕（←）'
    this.btnPause.title = '暫停 / 繼續（空白鍵）'
    this.btnNext.title = '下一幕（→）'
    controls.append(this.btnPrev, this.btnPause, this.btnNext, this.track, this.count, this.extra)
    this.root.append(this.svg, caption, controls, this.overlay)
    this.btnPrev.onclick = () => this.go(this.index - 1)
    this.btnNext.onclick = () => this.go(this.index + 1)
    this.btnPause.onclick = () => (this.playing ? this.pause() : this.resume())
    this.track.onclick = (e) => {
      if (!this.story) return
      const r = this.track.getBoundingClientRect()
      this.go(Math.floor(((e.clientX - r.left) / r.width) * this.story.scenes.length))
    }
  }

  /** A problem with the voice, shown under the caption until it is dealt with or the next play. */
  voiceNote(notice: Node | null) {
    this.note.replaceChildren(...(notice ? [notice] : []))
  }

  get active() {
    return !!this.story
  }

  load(story: Story) {
    this.stop()
    this.story = story
    this.castLayer.replaceChildren()
    this.actors.clear()
    // People on the left, machines on the right: the story reads as "someone asks a system".
    const order = { person: 0, bot: 1, service: 2, system: 3 }
    const cast = story.cast.map((m, i) => ({ m, i })).sort((a, b) => order[a.m.kind] - order[b.m.kind] || a.i - b.i)
    const gap = Math.min(220, (W - 160) / Math.max(1, cast.length - 1 || 1))
    const start = W / 2 - (gap * (cast.length - 1)) / 2
    cast.forEach(({ m, i }, slot) => {
      const x = cast.length === 1 ? W / 2 : start + slot * gap
      const node = svgEl('g', { transform: `translate(${x},${GROUND})` })
      const body = svgEl('g', { class: 'body' })
      body.append(svgEl('g', { transform: `scale(${SIZE})` }, figure(m.kind, this.hooks.colorFor(m, i), i)))
      const name = svgEl('g', { class: 'name', transform: 'translate(0,36)' })
      const w = textWidth(m.name, 15) + 22
      name.append(svgEl('rect', { x: -w / 2, y: -14, width: w, height: 28, rx: 14, 'stroke-width': 1.5 }))
      const t = svgEl('text', { 'text-anchor': 'middle', y: 5 })
      t.textContent = m.name
      name.append(t)
      node.append(body, name)
      node.style.opacity = '0'
      this.castLayer.append(node)
      this.actors.set(m.id, { member: m, x, node, body, shown: false })
    })
  }

  play(from = 0) {
    if (!this.story) return
    this.note.replaceChildren()
    this.playing = true
    void this.run(from, from === 0)
  }

  pause() {
    this.playing = false
    this.seq++
    this.hooks.speaker.stop()
    this.sync()
  }

  resume() {
    if (!this.story) return
    this.note.replaceChildren()
    this.playing = true
    void this.run(this.index >= this.story.scenes.length - 1 && this.overlay.childElementCount ? 0 : this.index, false)
  }

  go(i: number) {
    if (!this.story) return
    void this.run(Math.max(0, Math.min(i, this.story.scenes.length - 1)), false)
  }

  stop() {
    this.seq++
    this.playing = false
    this.hooks.speaker.stop()
    this.story = undefined
  }

  /** For the keyboard: space, arrows. */
  key(e: KeyboardEvent): boolean {
    if (!this.story) return false
    if (e.key === ' ') this.playing ? this.pause() : this.resume()
    else if (e.key === 'ArrowRight') this.go(this.index + 1)
    else if (e.key === 'ArrowLeft') this.go(this.index - 1)
    else return false
    return true
  }

  private sync() {
    if (!this.story) return
    const n = this.story.scenes.length
    this.count.textContent = `${this.index + 1} / ${n}`
    this.fill.style.width = `${((this.index + 1) / n) * 100}%`
    this.btnPause.textContent = this.playing ? '⏸' : '▶'
  }

  private ms(base: number) {
    return base / this.hooks.speed()
  }

  private animate(el: Element, frames: Keyframe[], duration: number, easing = 'cubic-bezier(.3,.7,.3,1)') {
    return el.animate(frames, { duration: this.ms(duration), easing, fill: 'forwards' }).finished.catch(() => undefined)
  }

  /** Who is on stage before scene `i`: everyone who entered or acted earlier and did not leave. */
  private presentBefore(i: number): Set<string> {
    const on = new Set<string>()
    for (const s of this.story!.scenes.slice(0, i)) {
      for (const a of s.actions) {
        if (a.do === 'exit') on.delete(a.who)
        else for (const id of involved(a)) on.add(id)
      }
    }
    return on
  }

  private async run(i: number, intro: boolean) {
    const story = this.story
    if (!story) return
    const seq = ++this.seq
    this.hooks.speaker.stop()
    this.index = i
    this.sync()
    this.overlay.replaceChildren()
    // Set the stage as it was at the start of this scene, without animation.
    const on = this.presentBefore(i)
    for (const [id, a] of this.actors) {
      a.shown = on.has(id)
      a.node.getAnimations().forEach((x) => x.cancel())
      a.body.getAnimations().forEach((x) => x.cancel())
      a.node.style.opacity = a.shown ? '1' : '0'
    }
    this.fx.replaceChildren()
    this.over.clear()
    if (intro) {
      const h = html('h2', '', story.title)
      const p = html('p', '', story.cast.map((c) => c.name).join('・'))
      this.overlay.append(h, p)
      this.line.textContent = ''
      this.banner.hidden = true
      this.stepTag.textContent = ''
      const speech = this.hooks.voiceOn() ? this.hooks.speaker.speak(story.title) : Promise.resolve(false)
      await Promise.all([speech, delay(this.ms(1800))])
      if (seq !== this.seq) return
      this.overlay.replaceChildren()
    }
    const scene = story.scenes[i]
    this.caption(scene)
    const started = Date.now()
    const speech = this.hooks.voiceOn() ? this.hooks.speaker.speak(scene.line) : Promise.resolve(false)
    this.hooks.speaker.prefetch(story.scenes.slice(i + 1, i + 3).map((s) => s.line))
    for (const a of scene.actions) {
      if (seq !== this.seq) return
      await this.act(a)
    }
    const heard = await speech
    if (seq !== this.seq) return
    const reading = Math.max(2600, Math.min(9000, 1400 + [...scene.line].length * 130))
    await delay(heard ? this.ms(700) : Math.max(this.ms(600), this.ms(reading) - (Date.now() - started)))
    if (seq !== this.seq || !this.playing) return
    if (i + 1 < story.scenes.length) return void this.run(i + 1, false)
    this.playing = false
    this.sync()
    this.overlay.append(html('h2', '', '完'), html('p', '', '按 ▶ 從頭再看一次'))
  }

  private caption(scene: StoryScene) {
    this.banner.hidden = !scene.if
    this.banner.textContent = scene.if ? `如果：${scene.if}` : ''
    this.line.textContent = scene.line
    this.stepTag.textContent = scene.step ? `對應${this.hooks.stepLabel(scene.step) ?? `節點 ${scene.step}`}` : ''
  }

  private async ensure(id: string) {
    const a = this.actors.get(id)
    if (!a || a.shown) return a
    a.shown = true
    a.node.style.opacity = '1'
    await this.animate(a.body, [{ transform: 'translateY(40px) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], 600)
    return a
  }

  private hop(a: Actor | undefined) {
    if (a) void this.animate(a.body, [{ transform: 'none' }, { transform: 'translateY(-14px)' }, { transform: 'none' }], 420, 'ease-out')
  }

  private place(node: SVGGElement, x: number, y: number) {
    node.setAttribute('transform', `translate(${x},${y})`)
    this.fx.append(node)
    return node
  }

  /** Puts `node` over a character, replacing whatever floated there before. */
  private placeOver(who: string, node: SVGGElement, x: number, y: number) {
    const old = this.over.get(who)
    if (old) void this.animate(old, [{ opacity: 1 }, { opacity: 0 }], 200).then(() => old.remove())
    this.over.set(who, node)
    return this.place(node, x, y)
  }

  private async act(a: StoryAction) {
    switch (a.do) {
      case 'enter':
        await this.ensure(a.who)
        return
      case 'exit': {
        const actor = this.actors.get(a.who)
        if (!actor?.shown) return
        actor.shown = false
        await this.animate(actor.node, [{ opacity: 1 }, { opacity: 0 }], 500)
        return
      }
      case 'screen': {
        const actor = await this.ensure(a.who)
        if (!actor) return
        // Beside the character, towards the middle of the stage.
        const x = Math.max(130, Math.min(W - 130, actor.x + (actor.x < W / 2 ? 150 : -150)))
        const fo = svgEl('foreignObject', { x: -115, y: -66, width: 230, height: 132 })
        const box = html('div', 'st-screen')
        const top = html('div', 'top')
        top.append(html('i', ''), html('i', ''), html('i', ''), document.createTextNode(a.title))
        box.append(top, ...(a.lines ?? []).map((l) => html('div', 'row', l)))
        fo.append(box)
        const g = this.place(svgEl('g'), x, 110)
        const inner = svgEl('g', { class: 'spin' })
        inner.append(fo)
        g.append(inner)
        this.hop(actor)
        await this.animate(inner, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }], 520)
        await delay(this.ms(700))
        return
      }
      case 'say': {
        const actor = await this.ensure(a.who)
        if (!actor) return
        const fo = svgEl('foreignObject', { x: -120, y: -96, width: 240, height: 96 })
        const box = html('div', 'st-bubble')
        box.append(html('span', '', a.text))
        fo.append(box)
        const g = this.placeOver(a.who, svgEl('g'), Math.max(130, Math.min(W - 130, actor.x)), GROUND - 160)
        const inner = svgEl('g', { class: 'fx-pop' })
        inner.append(fo)
        g.append(inner)
        this.hop(actor)
        await this.animate(inner, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'none', opacity: 1 }], 420)
        await delay(this.ms(1100))
        return
      }
      case 'send': {
        const from = await this.ensure(a.from)
        const to = await this.ensure(a.to)
        if (!from || !to) return
        this.hop(from)
        const g = svgEl('g')
        g.innerHTML = prop(a.prop)
        if (a.label) {
          const c = chip(a.label)
          c.setAttribute('transform', 'translate(0,38)')
          g.append(c)
        }
        this.fx.append(g)
        // From over the sender's head to over the receiver's, in an arc.
        const old = this.over.get(a.to)
        if (old) void this.animate(old, [{ opacity: 1 }, { opacity: 0 }], 200).then(() => old.remove())
        this.over.set(a.to, g)
        const frames: Keyframe[] = []
        for (let k = 0; k <= 12; k++) {
          const t = k / 12
          const x = from.x + (to.x - from.x) * t
          const y = OVER - Math.sin(Math.PI * t) * 90
          frames.push({ transform: `translate(${x}px, ${y}px) rotate(${(t - 0.5) * 16}deg)` })
        }
        await this.animate(g, frames, 1300, 'ease-in-out')
        this.hop(to)
        return
      }
      case 'think': {
        const actor = await this.ensure(a.who)
        if (!actor) return
        const g = this.placeOver(a.who, svgEl('g'), actor.x, OVER)
        const icon = svgEl('g', { class: 'spin' }, prop(a.prop))
        g.append(icon)
        if (a.label) {
          const c = chip(a.label)
          c.setAttribute('transform', 'translate(0,40)')
          g.append(c)
        }
        const spinning = a.prop === undefined || a.prop === 'gear'
        await this.animate(
          icon,
          spinning
            ? [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }]
            : [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1 }, { transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
          1400,
          spinning ? 'linear' : 'ease-in-out'
        )
        return
      }
      case 'ok':
      case 'fail': {
        const actor = await this.ensure(a.who)
        if (!actor) return
        const g = this.place(svgEl('g'), actor.x + 50, GROUND - 130)
        const badge = svgEl('g', { class: 'spin' }, a.do === 'ok' ? CHECK : CROSS)
        g.append(badge)
        await this.animate(badge, [{ transform: 'scale(0)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], 520)
        if (a.do === 'fail') {
          await this.animate(
            actor.body,
            [0, -10, 10, -8, 8, 0].map((dx) => ({ transform: `translateX(${dx}px)` })),
            480,
            'linear'
          )
        } else this.hop(actor)
        await delay(this.ms(300))
        return
      }
    }
  }
}

function involved(a: StoryAction): string[] {
  return a.do === 'send' ? [a.from, a.to] : [a.who]
}
