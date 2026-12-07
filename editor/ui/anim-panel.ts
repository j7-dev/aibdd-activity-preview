// 🎬 The cartoon: a storyboard written once by the person's LLM (the worker runs it in the
// background), then acted out by stage.ts with its own drawn characters.
import { modelLabel } from '../llm'
import { isStoryRecord, storyStorageKey, type StoryRecord } from '../protocol'
import { Stage } from '../stage'
import { storyPrompt } from '../story'
import { ACTOR_COLORS } from '../to-mermaid'
import { button, el, separator } from './dom'
import type { Flow } from './flow'
import { errorText, loadSaved, sha256, WORKER_UNAVAILABLE, workerUnavailable } from './jobs'
import type { Voice } from './voice'

/** The worker answers `running` at once; ask again this often until the storyboard is saved. */
const POLL_MS = 4000
const GIVE_UP_MS = 9 * 60_000
const WRITE_LABEL = '🎬 編寫動畫劇本'

export interface AnimDeps {
  flow: Flow
  voice: Voice
  speed(): number
  /** The person closed the cartoon from inside it. */
  onClose(): void
}

export function createAnimPanel(d: AnimDeps) {
  let open = false
  let storyKey = ''
  let writing = false

  const root = el('div', 'anim-view')
  root.hidden = true
  const empty = el('div', 'anim-empty')
  const btnWrite = button(WRITE_LABEL, undefined, 'primary')
  const status = el('p', 'anim-status')
  empty.append(
    el('h2', undefined, '把這個流程變成解說動畫'),
    el('p', undefined, '會請你正在用的 Claude Code（Sonnet）或 Codex 當編劇，把流程改編成有角色、道具和對話的分鏡，大約 30–90 秒。每份流程只需要寫一次，之後重播不花 token。'),
    btnWrite,
    status
  )

  const stage = new Stage({
    speaker: d.voice.speaker,
    voiceOn: () => d.voice.isOn(),
    speed: d.speed,
    colorFor: (m, i) => (m.kind === 'system' ? '#3b82f6' : m.kind === 'service' ? '#8b5cf6' : m.kind === 'bot' ? '#f59e0b' : ACTOR_COLORS[i % ACTOR_COLORS.length]),
    stepLabel: (id) => {
      const n = d.flow.graph?.nodes.get(id)
      if (!n) return undefined
      return n.kind === 'step' || n.kind === 'card' ? `步驟${n.stepId ? ` ${n.stepId}` : ''}：${n.text}` : `${n.kind === 'decision' ? '判斷' : '結果'}：${n.text}`
    }
  })
  const btnRewrite = button('↻', '重新編寫動畫劇本')
  const btnClose = button('✕', '關閉動畫（Esc）')
  stage.extra.append(separator(), d.voice.toggleButton(), btnRewrite, separator(), btnClose)
  root.append(empty, stage.root)

  async function currentStory() {
    if (!d.flow.graph) return undefined
    const p = storyPrompt(d.flow.graph, d.flow.title)
    return { ...p, key: await sha256(p.prompt) }
  }

  /** Still showing the storyboard for `key`: the answer that just came in is still wanted. */
  const showing = (key: string) => open && storyKey === key

  function showEmpty(text = '', error = false) {
    stage.stop()
    stage.root.hidden = true
    empty.hidden = false
    btnWrite.disabled = writing
    btnWrite.textContent = writing ? '✨ 編劇中…' : WRITE_LABEL
    status.textContent = text
    status.classList.toggle('err', error)
  }

  function playStory(record: StoryRecord) {
    empty.hidden = true
    stage.root.hidden = false
    stage.load(record.story)
    btnRewrite.title = `重新編寫動畫劇本（這份是 ${modelLabel(record)}）`
    d.voice.sync()
    stage.play(0)
  }

  async function show() {
    open = true
    root.hidden = false
    const s = await currentStory()
    if (!s || !open) return
    storyKey = s.key
    const saved = await loadSaved(storyStorageKey(s.key), isStoryRecord)
    if (!open) return
    if (saved) playStory(saved)
    else showEmpty(writing ? '編劇中，寫好會自動開始播放…' : '')
  }

  function hide() {
    open = false
    stage.stop()
    root.hidden = true
  }

  /** Starts the scriptwriter and asks every few seconds until the storyboard is saved. */
  async function write(fresh: boolean) {
    const s = await currentStory()
    if (!s || writing) return
    storyKey = s.key
    writing = true
    const started = Date.now()
    const fail = (text: string) => {
      writing = false
      if (showing(s.key)) showEmpty(text, true)
    }
    showEmpty('編劇中：正在請你的 LLM 把流程改編成分鏡，大約 30–90 秒，寫好會自動開始播放…')
    let first = true
    for (;;) {
      let state: 'running' | 'done'
      try {
        ;({ status: state } = await orca.plugin.request('story.generate', { key: s.key, prompt: s.prompt, ids: s.ids, fresh: first && fresh }, { timeoutMs: 120_000 }))
      } catch (err) {
        return fail(workerUnavailable(err) ? `${WORKER_UNAVAILABLE}。` : `編劇失敗：${errorText(err)}。可以再按一次試試。`)
      }
      first = false
      if (state === 'done') {
        writing = false
        const saved = await loadSaved(storyStorageKey(s.key), isStoryRecord)
        if (showing(s.key)) {
          if (saved) playStory(saved)
          else showEmpty('劇本寫好了，但讀不到存檔，請再按一次。', true)
        }
        return
      }
      if (Date.now() - started > GIVE_UP_MS) return fail('編劇超過 9 分鐘還沒完成，請再試一次。')
      if (showing(s.key)) status.textContent = `編劇中：已經 ${Math.round((Date.now() - started) / 1000)} 秒，寫好會自動開始播放…`
      await new Promise((r) => setTimeout(r, POLL_MS))
    }
  }

  btnWrite.addEventListener('click', () => void write(false))
  btnRewrite.addEventListener('click', () => void write(true))
  btnClose.addEventListener('click', d.onClose)

  return {
    root,
    isOpen: () => open,
    show,
    hide,
    /** The scene on screen again from its start (now with the voice). */
    replay: () => stage.resume(),
    voiceNote: (notice: Node | null) => stage.voiceNote(notice),
    /** Handles a key while open; answers whether it was the stage's. */
    key: (e: KeyboardEvent) => stage.key(e)
  }
}
