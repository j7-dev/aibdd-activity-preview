import { assert, mountWorker, test } from 'orca/testing'
import * as worker from './main'

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p
    return 'resolved'
  } catch (err) {
    return (err as { code?: string }).code ?? 'no code'
  }
}

test('the worker starts and answers its three requests (refusing bad input before running anything)', async () => {
  const w = await mountWorker(worker)
  assert.equal(await codeOf(w.request('story.generate', { key: 'not-hex!', prompt: 'p', ids: [] })), 'invalid_params')
  const speech = await codeOf(w.request('speech.synthesize', { text: 'hi', voice: 'not a voice' }))
  assert.ok(speech === 'invalid_params' || speech === 'not_found', speech)
  assert.notEqual(await codeOf(w.request('narration.generate', { key: 'k', prompt: 'p', ids: [], agent: 'nope' as 'claude' })), 'unknown_method')
})
