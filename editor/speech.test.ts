import { assert, test } from 'orca/testing'
import { classifyError, describeProblem, spokenText } from './speech'

test('captions are read without arrows, brackets, URL paths or HTTP verbs', () => {
  assert.equal(spokenText('「成功」 → 進入後台'), '成功，進入後台')
  assert.equal(spokenText('載入後台時取得身分 GET /api/admin/me'), '載入後台時取得身分')
  assert.equal(spokenText('開啟登入頁 /signin'), '開啟登入頁')
  assert.equal(spokenText('如果「密碼錯誤」 → 結果：401 Unauthorized，流程在這裡結束。'), '如果密碼錯誤，結果：401 Unauthorized，流程在這裡結束。')
  assert.equal(spokenText('管理員先打開登入頁面。'), '管理員先打開登入頁面。')
})

test('voice problems are sorted from worker errors and explained with a way out', () => {
  const err = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {})
  assert.equal(classifyError(err('微軟語音服務暫時不接受連線', 'unavailable')).kind, 'service')
  assert.equal(classifyError(err('uvx 結束代碼 1：edge_tts.exceptions.ConnectionClosedBeforeAudio: …')).kind, 'service')
  assert.equal(classifyError(err('找不到 edge-tts；請安裝 uv', 'not_found')).kind, 'missing')
  assert.equal(classifyError(err('no such method', 'unknown_method')).kind, 'worker')
  assert.equal(classifyError(err('took too long', 'timeout')).kind, 'other')

  const male = describeProblem({ kind: 'fallback', voice: 'zh-TW-YunJheNeural', used: 'zh-TW-HsiaoChenNeural' })
  assert.ok(male.text.includes('雲哲（男）') && male.text.includes('曉臻（女）'))
  assert.deepEqual(male.actions.map((a) => a.action), ['female', 'retry'])
  assert.equal(male.actions[0].action === 'female' && male.actions[0].voice, 'zh-TW-HsiaoChenNeural')
  // A female voice that fell back is not offered "switch to a female voice".
  const hsiaoyu = describeProblem({ kind: 'fallback', voice: 'zh-TW-HsiaoYuNeural', used: 'zh-TW-HsiaoChenNeural' })
  assert.deepEqual(hsiaoyu.actions.map((a) => a.action), ['retry'])
  assert.deepEqual(describeProblem({ kind: 'blocked' }).actions.map((a) => a.action), ['resume'])
  assert.ok(!describeProblem({ kind: 'service', voice: 'x' }).text.includes('Exception'))
})
