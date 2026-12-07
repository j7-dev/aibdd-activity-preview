// Pan and zoom over the drawn diagram: wheel to zoom at the pointer, drag to pan, double-click to
// fit. The player moves the camera through `frame`.

export interface Viewport {
  /** `whole`: the whole diagram in view. Otherwise (first open): fit the width, never above 100%,
   *  from the top, so a long flow opens readable and is panned down rather than shrunk to a speck. */
  fit(whole?: boolean): void
  /** Frames the given elements (or the whole diagram, when none) above `bottomInset` pixels kept
   *  free for the caption box; the canvas animates the move when it has the `anim` class. */
  frame(targets: Element[], bottomInset: number): void
}

export interface ViewportOptions {
  /** Pointer events on these (the player's controls) are not pans or fits. */
  isControl(target: Node): boolean
  /** The person grabbed the diagram. */
  onGrab(): void
}

export function createViewport(viewport: HTMLElement, canvas: HTMLElement, opts: ViewportOptions): Viewport {
  let scale = 1
  let tx = 0
  let ty = 0
  const apply = () => {
    canvas.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
  }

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
    apply()
  }

  function frame(targets: Element[], bottomInset: number) {
    const svg = canvas.querySelector('svg')
    if (!svg) return
    const vw = viewport.clientWidth
    const vh = viewport.clientHeight - bottomInset
    // Measure against the transform as drawn right now: the previous move may still be animating.
    const base = canvas.getBoundingClientRect()
    const drawn = new DOMMatrix(getComputedStyle(canvas).transform).a || scale
    let box: { x: number; y: number; w: number; h: number }
    if (targets.length) {
      const rects = targets.map((n) => n.getBoundingClientRect())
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
    const room = targets.length ? 0.62 : 0.94
    scale = Math.max(0.2, Math.min((vw * room) / box.w, (vh * room) / box.h, targets.length ? 1.35 : 1.2))
    tx = vw / 2 - (box.x + box.w / 2) * scale
    ty = Math.max(8, vh / 2) - (box.y + box.h / 2) * scale
    apply()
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
      apply()
    },
    { passive: false }
  )
  let drag: { x: number; y: number; tx: number; ty: number } | null = null
  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || opts.isControl(e.target as Node)) return
    opts.onGrab()
    canvas.classList.remove('anim')
    drag = { x: e.clientX, y: e.clientY, tx, ty }
    viewport.setPointerCapture(e.pointerId)
    viewport.classList.add('dragging')
  })
  viewport.addEventListener('pointermove', (e) => {
    if (!drag) return
    tx = drag.tx + e.clientX - drag.x
    ty = drag.ty + e.clientY - drag.y
    apply()
  })
  const endDrag = () => {
    drag = null
    viewport.classList.remove('dragging')
  }
  viewport.addEventListener('pointerup', endDrag)
  viewport.addEventListener('pointercancel', endDrag)
  viewport.addEventListener('dblclick', (e) => {
    if (opts.isControl(e.target as Node)) return
    canvas.classList.remove('anim')
    fit()
  })

  return { fit, frame }
}
