import { assert, test } from 'orca/testing'
import { parseActivity } from './parse'
import { toMermaid } from './to-mermaid'
import { buildTour } from './tour'

const tourOf = (lines: string[], narration?: Record<string, string>) => buildTour(toMermaid(parseActivity(lines.join('\n'))).graph, { narration })
const captions = (lines: string[]) => tourOf(lines).map((s) => s.caption)

test('the main path takes the happy branch; the others play afterwards as "what if"', () => {
  const c = captions(['STEP:1 @A 送出', 'DECISION:1a', '  -> 密碼錯誤 -> 401', '  -> 成功 -> STEP:2', 'STEP:2 @A 進入後台'])
  assert.deepEqual(c.slice(1), [
    '送出',
    '接下來分成 2 種情況：「密碼錯誤」、「成功」。先看「成功」。',
    '「成功」 → 進入後台',
    '主線看完了。接下來看其他 1 種情況。',
    '如果「密碼錯誤」 → 結果：401 Unauthorized，流程在這裡結束。',
    '以上就是完整流程。'
  ])
})

test('"否則" counts as the ordinary case, not a "no"', () => {
  const c = captions(['STEP:1 查詢', 'DECISION:1a', '  -> 已封鎖 -> 回傳空陣列', '  -> 否則 -> 回傳列表'])
  assert.ok(c.includes('「否則」 → 結果：回傳列表'))
  assert.ok(c.indexOf('「否則」 → 結果：回傳列表') < c.indexOf('如果「已封鎖」 → 結果：回傳空陣列'))
})

test('a decision with a question is one scene; a loop back says where it returns; asides are not read out', () => {
  const t = tourOf(['[STEP:1] @a 付款', '[DECISION:1a] 付款成功？', '  [BRANCH:1a:是（含分期）]', '  [BRANCH:1a:否 -> 1]', '[MERGE:1a]', '[STEP:2] @a 出貨'])
  const c = t.map((s) => s.caption)
  assert.ok(c.includes('判斷：付款成功？　分成 2 種情況：「是」、「否」。先看「是」。'))
  assert.ok(c.includes('如果「否」 → 回到「付款」重來。'))
  const choice = t.find((s) => s.tone === 'choice')!
  assert.equal(choice.edges.length, 3, 'the way in and both ways out are lit')
})

test('parallel paths are all shown before the flow goes past the join', () => {
  const c = captions([
    '[STEP:1] @a 開始',
    '[FORK:2a]',
    '  [PARALLEL:2a] @b {features/x/left.feature}',
    '  [PARALLEL:2a] @c {features/x/right.feature}',
    '[JOIN:2a]',
    '[STEP:3] @a 收尾'
  ])
  const i = (s: string) => c.indexOf(s)
  assert.ok(i('接下來 2 件事同時進行。') > 0)
  assert.ok(i('left') < i('收尾') && i('right') < i('收尾'))
})

test('every node is shown once the branches are played; narration replaces the generated line', () => {
  const lines = ['STEP:1 @A 送出', 'DECISION:1a', '  -> x -> STEP:2', '  -> y -> STEP:3', 'STEP:2 二', 'STEP:3 三']
  const graph = toMermaid(parseActivity(lines.join('\n'))).graph
  const shown = new Set(buildTour(graph).flatMap((s) => s.focus))
  for (const id of graph.nodes.keys()) assert.ok(shown.has(id), `${id} is shown`)
  const t = tourOf(lines, { _intro: '開場白', n1: '使用者按下送出。' })
  assert.equal(t[0].caption, '開場白')
  assert.equal(t[1].caption, '使用者按下送出。')
  assert.equal(t[1].speaker, 'A')
})
