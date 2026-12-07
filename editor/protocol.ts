// The contract between the editor frame and the worker: the requests the worker answers, what they
// take and give back, and where the answers are kept in the plugin's storage. Both sides import it.
import type { Story } from './story'

export type NarrationAgent = 'claude' | 'codex'

export interface NarrationRequest {
  /** Storage key the answer is kept under: a hash of `prompt`. */
  key: string
  prompt: string
  /** Node ids the answer may use; anything else in the answer is dropped. */
  ids: string[]
  /** Omit to let the worker pick: an agent running in Orca right now, else whichever CLI is installed. */
  agent?: NarrationAgent
}

/** Who wrote a saved answer and what it cost; shared by every record the worker saves. */
export interface AgentRecord {
  agent: NarrationAgent
  model: string
  /** Tokens the call used, when the CLI reports them. */
  tokens?: number
  at: number
}

export interface NarrationRecord extends AgentRecord {
  lines: Record<string, string>
}

export interface StoryRecord extends AgentRecord {
  story: Story
}

export interface StoryRequest {
  key: string
  prompt: string
  ids: string[]
  /** Throw away a saved storyboard and start over. */
  fresh?: boolean
}

export interface SpeechRequest {
  text: string
  voice: string
  /** Ask this voice even if it refused a moment ago. */
  force?: boolean
}

export interface SpeechAnswer {
  /** An mp3, base64. */
  audio: string
  mime: string
  engine: string
  /** The voice that read it: another one when the asked voice would not answer. */
  voice: string
}

declare module 'orca' {
  interface PluginRequests {
    'narration.generate': { input: NarrationRequest; output: NarrationRecord }
    /**
     * Writes a storyboard in a process of its own (a minute or two, longer than a request may wait
     * and than a worker is sure to live). Ask again until it answers `done`; the record is then in
     * storage.
     */
    'story.generate': { input: StoryRequest; output: { status: 'running' | 'done' } }
    /** One caption read aloud. */
    'speech.synthesize': { input: SpeechRequest; output: SpeechAnswer }
  }
}

export const narrationStorageKey = (key: string) => `narration:${key}`
export const storyStorageKey = (key: string) => `story:${key}`

/** The voices the player offers; the worker falls back to these when one will not answer. */
export const VOICES = [
  { id: 'zh-TW-HsiaoChenNeural', label: '曉臻（女）' },
  { id: 'zh-TW-YunJheNeural', label: '雲哲（男）' },
  { id: 'zh-TW-HsiaoYuNeural', label: '曉雨（女）' }
] as const

export function isNarrationRecord(value: unknown): value is NarrationRecord {
  const v = value as NarrationRecord | null
  return !!v && typeof v === 'object' && !!v.lines && typeof v.lines === 'object' && typeof v.agent === 'string'
}

export function isStoryRecord(v: unknown): v is StoryRecord {
  const r = v as StoryRecord | null
  return !!r && typeof r === 'object' && !!r.story && Array.isArray(r.story.scenes) && Array.isArray(r.story.cast)
}
