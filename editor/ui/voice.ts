// The voice setting shared by the player and the cartoon: on or off, which voice, and the notice
// shown when it cannot be heard. The Speaker (speech.ts) does the speaking.
import { describeProblem, Speaker, VOICES, type VoiceProblem } from '../speech'
import { button, el, setPressed } from './dom'
import type { Prefs } from './prefs'

export interface Voice {
  readonly speaker: Speaker
  isOn(): boolean
  /** A button that turns the voice on and off, kept in step with the setting wherever it is. */
  toggleButton(): HTMLButtonElement
  /** A button that cycles through the voices (hidden while the voice is off). */
  nameButton(): HTMLButtonElement
  /** A voice problem as a notice: what happened, and buttons that do something about it. */
  notice(problem: VoiceProblem, handlers: { onAct(): void; onClose(): void }): HTMLElement
  /** Labels again (the engine in use is known only after the first line). */
  sync(): void
}

/** `onChange`: the person turned the voice on or off or picked another one. */
export function createVoice(prefs: Prefs, onChange: () => void): Voice {
  const speaker = new Speaker()
  let on = prefs.flag('voice', true)
  const saved = prefs.get('voiceName', '')
  speaker.voice = VOICES.some((v) => v.id === saved) ? saved : VOICES[0].id
  const toggles: HTMLButtonElement[] = []
  const names: HTMLButtonElement[] = []

  function sync() {
    for (const b of toggles) {
      b.textContent = on ? '🔊' : '🔇'
      b.title = on ? `關閉語音${speaker.engine ? `（${speaker.engine}）` : ''}` : '開啟語音：把字幕唸出來'
      setPressed(b, on)
    }
    for (const b of names) {
      b.hidden = !on
      b.textContent = VOICES.find((v) => v.id === speaker.voice)?.label ?? '聲音'
    }
  }

  function toggle() {
    on = !on
    prefs.setFlag('voice', on)
    speaker.reset()
    if (!on) speaker.stop()
    sync()
    onChange()
  }

  function useVoice(id: string) {
    speaker.voice = id
    prefs.set('voiceName', id)
    sync()
  }

  function nextVoice() {
    const i = VOICES.findIndex((v) => v.id === speaker.voice)
    useVoice(VOICES[(i + 1) % VOICES.length].id)
    speaker.retry()
    onChange()
  }

  function notice(problem: VoiceProblem, { onAct, onClose }: { onAct(): void; onClose(): void }) {
    const { text, actions } = describeProblem(problem)
    const box = el('div', 'voice-notice')
    box.setAttribute('role', 'status')
    box.append(el('span', 'msg', `${problem.kind === 'fallback' ? '🔈' : '🔇'} ${text}`))
    actions.forEach((a, i) => {
      const b = button(a.label, undefined, i === 0 ? 'primary' : undefined)
      b.addEventListener('click', () => {
        if (a.action === 'female') useVoice(a.voice)
        if (a.action !== 'resume') speaker.retry()
        onAct()
      })
      box.append(b)
    })
    const close = button('✕', '關閉提示', 'close')
    close.addEventListener('click', onClose)
    box.append(close)
    return box
  }

  // Every click or key press in the editor unlocks the voice for whatever plays later.
  document.addEventListener('pointerdown', () => speaker.unlock(), true)
  document.addEventListener('keydown', () => speaker.unlock(), true)

  return {
    speaker,
    isOn: () => on,
    toggleButton() {
      const b = button('🔊')
      b.addEventListener('click', toggle)
      toggles.push(b)
      sync()
      return b
    },
    nameButton() {
      const b = button('', '換一個聲音')
      b.addEventListener('click', nextVoice)
      names.push(b)
      sync()
      return b
    },
    notice,
    sync
  }
}
