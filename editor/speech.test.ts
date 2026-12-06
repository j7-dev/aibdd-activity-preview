import { assert, test } from 'orca/testing'
import { spokenText } from './speech'

test('captions are read without arrows, brackets, URL paths or HTTP verbs', () => {
  assert.equal(spokenText('「成功」 → 進入後台'), '成功，進入後台')
  assert.equal(spokenText('載入後台時取得身分 GET /api/admin/me'), '載入後台時取得身分')
  assert.equal(spokenText('開啟登入頁 /signin'), '開啟登入頁')
  assert.equal(spokenText('如果「密碼錯誤」 → 結果：401 Unauthorized，流程在這裡結束。'), '如果密碼錯誤，結果：401 Unauthorized，流程在這裡結束。')
  assert.equal(spokenText('管理員先打開登入頁面。'), '管理員先打開登入頁面。')
})
