// ✨ Plain-language narration for the player: written once per flow by the person's own LLM CLI
// (via the worker), saved under a hash of the prompt, then switched on and off at will.
import { modelLabel } from '../llm'
import { narrationPrompt } from '../narrate'
import { isNarrationRecord, narrationStorageKey, type NarrationRecord } from '../protocol'
import type { Narration } from '../tour'
import { button } from './dom'
import type { Flow } from './flow'
import { errorCode, errorText, loadSaved, sha256, WORKER_UNAVAILABLE, workerUnavailable } from './jobs'
import type { Prefs } from './prefs'

export interface NarrationDeps {
  flow: Flow
  prefs: Prefs
  setStatus(text: string, error?: boolean): void
  /** The lines to use changed (loaded, written, switched on or off). */
  onChange(): void
}

export function createNarration(d: NarrationDeps) {
  let key = ''
  let record: NarrationRecord | undefined
  let on = d.prefs.flag('narrate', true)
  let generating = false

  const btnNarrate = button('✨ 白話旁白')
  const btnRegen = button('↻', '重新生成白話旁白')
  btnRegen.hidden = true

  const prompt = () => (d.flow.graph ? narrationPrompt(d.flow.graph, d.flow.title) : undefined)

  function sync() {
    btnRegen.hidden = !record || generating
    btnNarrate.disabled = generating
    btnNarrate.textContent = generating ? '✨ 生成中…' : record ? '✨ 白話' : '✨ 白話旁白'
    btnNarrate.setAttribute('aria-pressed', String(!!record && on))
    btnNarrate.title = record
      ? `切換白話旁白 / 原文（${modelLabel(record)}）`
      : '用你正在用的 Claude Code 或 Codex 把步驟改寫成白話旁白（每個流程只需一次，結果會保存）'
  }

  /** Picks up narration saved for exactly this flow, if any. */
  async function load() {
    const p = prompt()
    if (!p) return
    const k = await sha256(p.prompt)
    if (k === key) return
    key = k
    record = undefined
    const saved = await loadSaved(narrationStorageKey(k), isNarrationRecord)
    if (k === key && saved) record = saved
    sync()
    d.onChange()
  }

  async function generate() {
    const p = prompt()
    if (!p || generating) return
    const k = await sha256(p.prompt)
    generating = true
    sync()
    d.setStatus('正在請你的 LLM 寫白話旁白，通常 5–30 秒…')
    try {
      const answer = await orca.plugin.request('narration.generate', { key: k, prompt: p.prompt, ids: p.ids }, { timeoutMs: 120_000 })
      if (k === key || !key) {
        key = k
        record = answer
        on = true
        d.prefs.setFlag('narrate', true)
      }
      d.setStatus(`旁白已生成並保存（${answer.model}${answer.tokens ? `，用了 ${answer.tokens} tokens` : ''}）。同一份流程下次播放不再花 token。`)
    } catch (err) {
      d.setStatus(
        workerUnavailable(err)
          ? `${WORKER_UNAVAILABLE}，才能用 LLM 寫旁白。`
          : errorCode(err) === 'timeout'
            ? 'LLM 超過 2 分鐘沒有回覆，請再試一次。'
            : `旁白生成失敗：${errorText(err)}`,
        true
      )
    } finally {
      generating = false
      sync()
      d.onChange()
    }
  }

  btnNarrate.addEventListener('click', () => {
    if (!record) return void generate()
    on = !on
    d.prefs.setFlag('narrate', on)
    sync()
    d.onChange()
  })
  btnRegen.addEventListener('click', () => void generate())
  sync()

  return {
    buttons: [btnNarrate, btnRegen] as HTMLElement[],
    load,
    /** The lines to play with, when there are some and they are switched on. */
    lines: (): Narration | undefined => (on ? record?.lines : undefined)
  }
}
