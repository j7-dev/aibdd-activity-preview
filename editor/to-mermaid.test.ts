import { assert, test } from 'orca/testing'
import { parseActivity } from './parse'
import { esc, splitLabel, toMermaid } from './to-mermaid'

const edgesOf = (code: string) =>
  code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^n\d+ (-->|-\.->)/.test(l))

test('loose: an unnamed decision branches straight from the step; its targets get no implicit edge', () => {
  const r = toMermaid(
    parseActivity(
      [
        'STEP:1 @A 送出 {features/x/a.feature}',
        'DECISION:1a',
        '  -> 成功 -> STEP:2',
        '  -> 失敗 -> STEP:3',
        'STEP:2 成功頁',
        'STEP:3 失敗頁'
      ].join('\n')
    )
  )
  // n1 = STEP 1 (the decision has no node of its own), n2 = STEP 2, n3 = STEP 3
  assert.deepEqual(edgesOf(r.code), ['n1 -->|"成功"| n2', 'n1 -->|"失敗"| n3'])
  assert.ok(!/1a/.test(r.code), 'decision ids are not shown')
  assert.deepEqual(r.warnings, [])
})

test('a decision with a question keeps a diamond showing the question', () => {
  const r = toMermaid(parseActivity(['[STEP:1] a', '[DECISION:1a] 付款成功？', '  [BRANCH:1a:是]', '[MERGE:1a]', '[STEP:2] b'].join('\n')))
  assert.ok(r.code.includes('n2{"付款成功？"}:::decision'))
  assert.deepEqual(edgesOf(r.code), ['n1 --> n2', 'n2 -->|"是"| n3'])
})

test('loose: sections become stacked subgraphs; text targets become outcome nodes that flow on', () => {
  const r = toMermaid(
    parseActivity(['# 標題', '# ── 一 ──', 'STEP:1 a', 'DECISION:1a', '  -> x -> 結果 X', 'STEP:2 b', '# ── 二 ──', 'STEP:3 c'].join('\n'))
  )
  assert.ok(r.code.includes('subgraph sec1["一"]'))
  assert.ok(r.code.includes('subgraph sec2["二"]'))
  assert.ok(r.code.includes('n2(["結果 X"]):::outcome'))
  assert.deepEqual(edgesOf(r.code), ['n1 -->|"x"| n2', 'n2 --> n3'])
  assert.ok(r.code.includes('sec1 ~~~ sec2'), 'sections are stacked in reading order')
})

test('a bare number is a step when one has that id, otherwise an HTTP outcome; errors end the flow', () => {
  const r = toMermaid(
    parseActivity(
      ['STEP:1 查詢', 'DECISION:1a', '  -> 已封鎖 -> 403', '  -> 重新整理 -> 2', '  -> 否則 -> 回傳', 'STEP:2 重查', 'STEP:3 下一步'].join('\n')
    )
  )
  // n1 STEP 1, n2 "403", n3 "回傳", n4 STEP 2, n5 STEP 3
  assert.ok(r.code.includes(`n2(["<span class='ap-code'>403</span> Forbidden"]):::outcome-bad`))
  assert.deepEqual(edgesOf(r.code), [
    'n1 -->|"已封鎖"| n2',
    'n1 -->|"否則"| n3',
    // STEP 2 is a decision target, so "回傳" does not flow into it; STEP 2 flows on to STEP 3.
    'n4 --> n5',
    'n1 -->|"重新整理"| n4'
  ])
  assert.deepEqual(r.warnings, [])
})

test('strict: branches merge into the next step, loop-back is dashed, fork fans out and joins', () => {
  const r = toMermaid(
    parseActivity(
      [
        '[INITIAL]',
        '[STEP:1] @a {features/x/one.feature}',
        '[DECISION:1a] ok?',
        '  [BRANCH:1a:yes] @a {features/x/yes.feature}',
        '  [BRANCH:1a:no -> 1]',
        '[MERGE:1a]',
        '[FORK:2a]',
        '  [PARALLEL:2a] @b {features/x/p1.feature}',
        '  [PARALLEL:2a] @a {features/x/p2.feature}',
        '[JOIN:2a]',
        '[FINAL]'
      ].join('\n')
    )
  )
  // n1 start, n2 STEP 1, n3 DECISION, n4 yes-branch, n5 fork, n6 p1, n7 p2, n8 join, n9 end
  assert.deepEqual(edgesOf(r.code), [
    'n1 --> n2',
    'n2 --> n3',
    'n3 -->|"yes"| n4',
    'n4 --> n5',
    'n5 --> n6',
    'n5 --> n7',
    'n6 --> n8',
    'n7 --> n8',
    'n8 --> n9',
    'n3 -.->|"no"| n2'
  ])
  assert.deepEqual([...r.actorClasses.keys()], ['a', 'b'])
})

test('a reference to a missing step is drawn and warned about', () => {
  const r = toMermaid(parseActivity(['STEP:1 a', 'DECISION:1a', '  -> x -> STEP:42'].join('\n')))
  assert.ok(r.code.includes('STEP 42 不存在'))
  assert.equal(r.warnings.length, 1)
})

test('step cards: short title by default, the aside and file only with details', () => {
  const src = 'STEP:1 @Admin 開啟登入頁 /signin（舊網址導向 /signin）{features/identity/admin-login.feature}'
  const compact = toMermaid(parseActivity(src)).code
  assert.ok(compact.includes(`<span class='ap-title'>開啟登入頁 /signin</span>`))
  assert.ok(!compact.includes('ap-detail') && !compact.includes('admin-login.feature'))
  const full = toMermaid(parseActivity(src), { details: true }).code
  assert.ok(full.includes(`<span class='ap-detail'>舊網址導向 /signin</span>`))
  assert.ok(full.includes(`<span class='ap-file'>admin-login.feature</span>`))
})

test('splitLabel moves asides and a long colon tail into the detail', () => {
  assert.deepEqual(splitLabel('系統驗證每個 /api/admin 請求：簽章與型別、撤銷版本號 tv（被撤銷回 401）'), {
    title: '系統驗證每個 /api/admin 請求',
    detail: '簽章與型別、撤銷版本號 tv；被撤銷回 401'
  })
  assert.deepEqual(splitLabel('查看儀表板'), { title: '查看儀表板', detail: undefined })
  assert.deepEqual(splitLabel('（只有括號）'), { title: '（只有括號）' })
})

test('notes are collected and labels are escaped', () => {
  const r = toMermaid(parseActivity('STEP:1 @A 說 "hi" <b>|x| {features/x/a.feature} # CiC(AMB): 哪個 hi？'))
  assert.deepEqual(
    r.notes.map((n) => [n.where, n.category, n.text]),
    [['步驟 1', 'AMB', '哪個 hi？']]
  )
  assert.equal(esc('a "b" <c> #d |e|'), 'a #quot;b#quot; #lt;c#gt; #35;d #124;e#124;')
  assert.ok(!/"hi"/.test(r.code))
})

test('"403 目前不開放報名" is an error outcome with the project words, and ends the flow', () => {
  const r = toMermaid(parseActivity(['STEP:1 報名', 'DECISION:1a', '  -> 關閉 -> 403 目前不開放報名', '  -> 通過 -> 寫入', 'STEP:2 下一步'].join('\n')))
  assert.ok(r.code.includes(`n2(["<span class='ap-code'>403</span> 目前不開放報名"]):::outcome-bad`))
  assert.deepEqual(edgesOf(r.code), ['n1 -->|"關閉"| n2', 'n1 -->|"通過"| n3', 'n3 --> n4'])
})
