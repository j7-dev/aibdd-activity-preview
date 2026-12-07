// Building the editor's DOM. Text goes in as textContent, never markup: titles, captions and the
// storyboard come from the file or from a model.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}

export function button(text: string, title?: string, cls?: string): HTMLButtonElement {
  const b = el('button', cls, text)
  if (title) b.title = title
  return b
}

export const separator = () => el('span', 'sep')

export function addStyle(css: string) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
}

export const setPressed = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on))
