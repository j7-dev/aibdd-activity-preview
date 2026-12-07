// Writes the player's plain-language narration and the cartoon's storyboard with the LLM CLI the
// person already uses, on their own subscription (agents.ts), and reads captions aloud (speech.ts).
// Each call loads no tools, project files, settings, hooks or MCP servers; answers are kept in the
// plugin's storage, so playing the same flow again costs nothing.
import type { OrcaWorkerApi } from 'orca/worker'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NARRATION_SYSTEM, parseNarration } from '../editor/narrate'
import { narrationStorageKey, type NarrationRecord } from '../editor/protocol'
import { ask, pickAgent, recordOf, saveRecord } from './agents'
import { createSpeech } from './speech'
import { storyJob } from './story-job'

export default function activate(orca: OrcaWorkerApi) {
  orca.panels.handle('story.generate', (input) => storyJob(orca, input))

  const speech = createSpeech(orca)
  orca.panels.handle('speech.synthesize', (input, context) => speech(input, context.signal))

  orca.panels.handle('narration.generate', async (input, { signal }) => {
    const { agent, cli } = await pickAgent(orca, input.agent)
    // An empty folder, so the CLI picks up no project instructions (CLAUDE.md, AGENTS.md).
    const cwd = await mkdtemp(join(tmpdir(), 'activity-narration-'))
    try {
      orca.log(`narration ${input.key}: ${agent} (${input.prompt.length} chars)`)
      const reply = await ask(agent, cli, NARRATION_SYSTEM, input.prompt, 'fast', cwd, signal)
      const record: NarrationRecord = { lines: parseNarration(reply.answer, input.ids), ...recordOf(agent, reply) }
      await saveRecord(orca, narrationStorageKey(input.key), record)
      return record
    } finally {
      await rm(cwd, { recursive: true, force: true }).catch(() => {})
    }
  })
}
