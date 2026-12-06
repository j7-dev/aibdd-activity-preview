import { assert, test } from 'orca/testing'
import { parseActivity, type DecisionItem, type ForkItem, type StepItem } from './parse'

test('loose dialect: title, sections, actors, steps and -> branches', () => {
  const a = parseActivity(
    [
      '# 後台登入',
      '',
      '[ACTOR] Admin {specs/actors/Admin.md}',
      '# ─── 主線：登入 ───',
      'STEP:1 @Admin 開啟登入頁 /signin（舊網址導向）{features/identity/admin-login.feature}',
      'DECISION:1a',
      '  -> 帳號存在且密碼正確 -> STEP:2',
      '  -> role=admin 或站上僅 1 個帳號 -> effectiveRole=admin，能力為全部',
      'STEP:2 系統簽發 JWT {features/identity/admin-login.feature}'
    ].join('\n')
  )
  assert.equal(a.title, '後台登入')
  assert.deepEqual(a.actors, [{ name: 'Admin', binding: 'specs/actors/Admin.md', line: 3 }])
  assert.deepEqual(a.warnings, [])
  assert.deepEqual(
    a.items.map((i) => i.kind),
    ['section', 'step', 'decision', 'step']
  )
  const step = a.items[1] as StepItem
  assert.equal(step.actor, 'Admin')
  assert.equal(step.label, '開啟登入頁 /signin（舊網址導向）')
  assert.equal(step.binding, 'features/identity/admin-login.feature')
  const d = a.items[2] as DecisionItem
  assert.deepEqual(d.refs, [
    { guard: '帳號存在且密碼正確', target: { kind: 'step', id: '2' }, line: 7 },
    { guard: 'role=admin 或站上僅 1 個帳號', target: { kind: 'text', text: 'effectiveRole=admin，能力為全部' }, line: 8 }
  ])
  assert.equal((a.items[3] as StepItem).actor, undefined)
})

test('strict v7: nested decisions, loop-back branch, fork paths and CiC notes', () => {
  const a = parseActivity(
    [
      '[ACTIVITY] 訂單',
      '[ACTOR] buyer -> {specs/actors/buyer.md} # CiC(GAP): 缺少訪客',
      '[INITIAL]',
      '[STEP:1] @buyer {features/order/下單.feature}',
      '[DECISION:1a] 付款成功？',
      '  [BRANCH:1a:是] @buyer {features/order/建立訂單.feature}',
      '    [DECISION:1a1] 要發票？',
      '      [BRANCH:1a1:要] {features/order/開發票.feature}',
      '      [BRANCH:1a1:不要]',
      '    [MERGE:1a1]',
      '  [BRANCH:1a:否 -> 1] @buyer {features/order/重試.feature} # CiC(BDY): 重試上限？',
      '[MERGE:1a]',
      '[FORK:2a]',
      '  [PARALLEL:2a] @buyer {features/order/通知.feature}',
      '  [PARALLEL:2a]',
      '    [STEP:2ab] {features/order/出貨.feature}',
      '[JOIN:2a]',
      '[FINAL]'
    ].join('\n')
  )
  assert.equal(a.title, '訂單')
  assert.deepEqual(a.warnings, [])
  assert.deepEqual(a.actors[0].note, { category: 'GAP', text: '缺少訪客' })
  assert.deepEqual(
    a.items.map((i) => i.kind),
    ['initial', 'step', 'decision', 'fork', 'final']
  )
  const d = a.items[2] as DecisionItem
  assert.equal(d.description, '付款成功？')
  assert.equal(d.branches.length, 2)
  assert.equal(d.branches[0].guard, '是')
  assert.equal(d.branches[0].body.length, 1)
  assert.equal((d.branches[0].body[0] as DecisionItem).branches.length, 2)
  assert.equal(d.branches[1].guard, '否')
  assert.equal(d.branches[1].loopTarget, '1')
  assert.deepEqual(d.branches[1].note, { category: 'BDY', text: '重試上限？' })
  const f = a.items[3] as ForkItem
  assert.equal(f.paths.length, 2)
  assert.equal(f.paths[1].body.length, 1)
  assert.equal((f.paths[1].body[0] as StepItem).id, '2ab')
})

test('bad lines become warnings, never throw', () => {
  const a = parseActivity(['-> 孤兒分支 -> STEP:1', 'WHATEVER here', '[MERGE:9z]', '[STEP:1'].join('\n'))
  assert.deepEqual(
    a.warnings.map((w) => w.line),
    [1, 2, 3, 4]
  )
  assert.equal(a.items.length, 0)
})

test('a # inside a label is kept when not preceded by a space', () => {
  const a = parseActivity('STEP:1 @Dev 寫 C# 程式 {features/x/a.feature}')
  assert.equal((a.items[0] as StepItem).label, '寫 C# 程式')
})
