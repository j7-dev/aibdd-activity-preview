import { assert, test } from 'orca/testing'
import { narrationPrompt, parseNarration } from './narrate'
import { parseActivity } from './parse'
import { toMermaid } from './to-mermaid'

test('the prompt is a compact table of steps and results, with the condition that leads to each', () => {
  const graph = toMermaid(
    parseActivity(['# 登入', 'STEP:1 @Admin 送出帳密 {features/identity/login.feature} # CiC(AMB): 備註不送出', 'DECISION:1a', '  -> 密碼錯誤 -> 401', '  -> 成功 -> STEP:2', 'STEP:2 @Admin 進入後台'].join('\n'))
  ).graph
  const { prompt, ids } = narrationPrompt(graph, '登入')
  assert.equal(prompt, ['流程：登入', 'n1|步驟|Admin|送出帳密|', 'n2|失敗結果，流程結束|系統|401 Unauthorized|密碼錯誤', 'n3|步驟|Admin|進入後台|成功'].join('\n'))
  assert.deepEqual(ids, ['n1', 'n2', 'n3'])
  assert.ok(!prompt.includes('login.feature') && !prompt.includes('備註'), 'file names and notes cost tokens and are left out')
})

test('parseNarration keeps known ids from the JSON in the answer and drops the rest', () => {
  const answer = '好的：\n```json\n{"_intro":"這是登入流程。","n1":" 管理員送出帳號密碼。 ","n9":"不存在的節點","n2":42}\n```'
  assert.deepEqual(parseNarration(answer, ['n1', 'n2']), { _intro: '這是登入流程。', n1: '管理員送出帳號密碼。' })
  assert.throws(() => parseNarration('抱歉，我不能。', ['n1']))
  assert.throws(() => parseNarration('{"n9":"x"}', ['n1']))
})
