import { assert, test } from 'orca/testing'
import { parseActivity } from './parse'
import { parseStoryAnswer, storyPrompt, validateStory } from './story'
import { toMermaid } from './to-mermaid'

test('the scriptwriter gets the steps and the arrows between them, through fork bars', () => {
  const graph = toMermaid(
    parseActivity(['[STEP:1] @a 開始', '[FORK:2a]', '  [PARALLEL:2a] @b {features/x/left.feature}', '  [PARALLEL:2a] @c {features/x/right.feature}', '[JOIN:2a]', '[STEP:3] @a 收尾'].join('\n'))
  ).graph
  const { prompt, ids } = storyPrompt(graph, '測試')
  assert.ok(prompt.startsWith('流程：測試\n節點'))
  assert.ok(prompt.includes('n1|步驟|a|開始'))
  // n1 -> fork bar -> n3 / n4: the bar is walked through.
  assert.ok(prompt.includes('n1>n3') && prompt.includes('n1>n4'), prompt)
  assert.deepEqual(ids, ['n1', 'n3', 'n4', 'n6'])
})

test('validateStory keeps what the stage can act and drops the rest', () => {
  const { story, dropped } = validateStory(
    {
      title: '登入',
      cast: [{ id: 'mei', name: '管理員小美', kind: 'person' }, { id: 'sys', name: '後台', kind: 'system' }, { id: 'x', kind: 'person' }],
      scenes: [
        {
          step: 'n1',
          line: '小美送出帳號密碼。',
          actions: [
            { do: 'send', from: 'mei', to: 'sys', prop: 'envelope', label: '帳密' },
            { do: 'send', from: 'mei', to: 'sys', prop: 'rocket' },
            { do: 'dance', who: 'mei' },
            { do: 'say', who: 'ghost', text: 'hi' },
            { do: 'ok', who: 'sys' }
          ]
        },
        { step: 'n99', if: '密碼錯', line: '如果密碼錯…', actions: [{ do: 'fail', who: 'sys' }] },
        { line: '' }
      ]
    },
    ['n1']
  )
  assert.equal(story.cast.length, 2)
  assert.deepEqual(story.scenes[0].actions.map((a) => a.do), ['send', 'ok'])
  assert.equal(story.scenes[1].step, undefined, 'an unknown node id is not shown')
  assert.equal(story.scenes[1].if, '密碼錯')
  assert.equal(story.scenes.length, 2)
  assert.equal(dropped, 5)
})

test('a storyboard is found in a chatty answer; an answer without one is refused', () => {
  const answer = '這是分鏡：\n```json\n{"title":"t","cast":[{"id":"a","name":"A","kind":"bot"}],"scenes":[{"line":"嗨","actions":[{"do":"enter","who":"a"}]}]}\n```'
  assert.equal(parseStoryAnswer(answer, []).story.cast[0].kind, 'bot')
  assert.throws(() => parseStoryAnswer('抱歉', []))
  assert.throws(() => validateStory({ cast: [], scenes: [] }, []))
})
