// The storyboard: one longer LLM call (a minute or two) that must outlive the request asking for it.
import type { OrcaWorkerApi } from 'orca/worker'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { storyStorageKey, type NarrationAgent, type StoryRecord, type StoryRequest } from '../editor/protocol'
import { parseStoryAnswer, STORY_SYSTEM } from '../editor/story'
import { ask, pickAgent, recordOf, RUNNERS, saveRecord, type Reply } from './agents'
import { alive, childEnv, errorText, exitError } from './process'

/** A run older than this is treated as lost and started again. */
const STORY_LIMIT = 8 * 60_000

interface JobMeta {
  agent: NarrationAgent
  pid?: number
  started: number
}

/** Checks the answer against the format and keeps it; the editor then reads it from storage. */
async function saveStory(orca: OrcaWorkerApi, input: StoryRequest, agent: NarrationAgent, reply: Reply) {
  const { story, dropped } = parseStoryAnswer(reply.answer, input.ids)
  orca.log(`story ${input.key}: done (${story.scenes.length} scenes${dropped ? `, dropped ${dropped} pieces outside the format` : ''})`)
  const record: StoryRecord = { story, ...recordOf(agent, reply) }
  await saveRecord(orca, storyStorageKey(input.key), record)
}

/**
 * A storyboard takes longer than a panel request may wait, and Orca may stop an idle worker in the
 * middle (taking its child processes with it). So the CLI runs detached, in a folder of its own,
 * writing its answer and exit code to files; each call looks at that folder: done → save and answer
 * `done`; still running → `running`; nothing there (or a dead run) → start it.
 */
export async function storyJob(orca: OrcaWorkerApi, input: StoryRequest): Promise<{ status: 'running' | 'done' }> {
  if (!/^[0-9a-f]{8,64}$/.test(input.key)) throw Object.assign(new Error('bad key'), { code: 'invalid_params' })
  const dir = join(tmpdir(), 'aibdd-activity-preview-story', input.key)
  const file = (name: string) => join(dir, name)
  const read = (name: string) => readFile(file(name), 'utf8').catch(() => '')
  const cleanUp = () => rm(dir, { recursive: true, force: true }).catch(() => {})
  if (input.fresh) {
    await orca.storage.delete(storyStorageKey(input.key))
    await rm(dir, { recursive: true, force: true })
  } else if (await orca.storage.get(storyStorageKey(input.key))) {
    return { status: 'done' }
  }

  const job = await read('job.json')
  if (job) {
    const meta = JSON.parse(job) as JobMeta
    if (existsSync(file('exit.txt'))) {
      try {
        const code = (await read('exit.txt')).trim()
        const out = { stdout: await read('out.txt'), stderr: await read('err.txt') }
        if (code !== '0') throw exitError(meta.agent, code, out.stderr || out.stdout)
        await saveStory(orca, input, meta.agent, await RUNNERS[meta.agent].reply(out, 'smart', dir))
        return { status: 'done' }
      } catch (err) {
        orca.log(`story ${input.key} failed: ${errorText(err)}`)
        throw err
      } finally {
        await cleanUp()
      }
    }
    if (alive(meta.pid) && Date.now() - meta.started < STORY_LIMIT) return { status: 'running' }
    await rm(dir, { recursive: true, force: true })
  }

  const { agent, cli } = await pickAgent(orca, undefined)
  await mkdir(dir, { recursive: true })
  orca.log(`story ${input.key}: ${agent} (${input.prompt.length} chars)`)
  if (process.platform === 'win32') {
    // No detached shell here: run it inside this request and hope it finishes in time.
    try {
      await saveStory(orca, input, agent, await ask(agent, cli, STORY_SYSTEM, input.prompt, 'smart', dir, new AbortController().signal))
      return { status: 'done' }
    } finally {
      await cleanUp()
    }
  }
  const runner = RUNNERS[agent]
  await writeFile(file('prompt.txt'), runner.stdin(STORY_SYSTEM, input.prompt))
  const child = spawn('/bin/sh', ['-c', '"$0" "$@" < prompt.txt > out.txt 2> err.txt; echo $? > exit.txt', cli, ...runner.args(STORY_SYSTEM, 'smart', dir)], {
    cwd: dir,
    env: childEnv(),
    stdio: 'ignore',
    detached: true
  })
  child.unref()
  const meta: JobMeta = { agent, pid: child.pid, started: Date.now() }
  await writeFile(file('job.json'), JSON.stringify(meta))
  return { status: 'running' }
}
