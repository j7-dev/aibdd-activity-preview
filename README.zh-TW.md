# AIBDD Activity Preview

[English](README.md) | **繁體中文**

一個 Orca 自訂編輯器，把 AIBDD 的 `.activity` 檔畫成好讀的步驟流程圖。
在 Orca 打開 `.activity` 檔，切到 Source 旁邊的 **Activity Flow** 分頁即可。

- 唯讀：絕不寫入檔案。在 Source 裡編輯，圖會自動重畫。
- 同時支援嚴格的 v7 語法（`[STEP:1]`、`[DECISION:2a]`、`[BRANCH:2a:guard]`、
  `[FORK]`/`[PARALLEL]`/`[JOIN]`、回圈 `[BRANCH:4a:否 -> 3]`）與寬鬆寫法
  （`STEP:1`、`DECISION:2a` 搭配 `-> guard -> STEP:3` 或 `-> guard -> 自由文字`、`# ───` 段落標題）。
- 卡片顯示編號徽章、角色（actor）與簡短標題。括號內的補充說明與 spec 檔名預設隱藏，
  按 **細節** 才顯示。決策 id（`1a`、`2a`）永遠不顯示：沒有問句的決策直接從所屬步驟分岔，
  條件寫在各條箭頭上。
- HTTP 結果顯示為 `403 Forbidden`（或檔案自己的文字，如 `403 目前不開放報名`）；錯誤結果
  為紅色並結束流程，其他結果則接續到下一步。
- 以 ELK 排版：主線保持筆直，連線以直角轉折。
- 步驟依角色上色；`# CiC(...)` 註記與解析警告列在側邊欄。
- 拖曳平移、滾輪縮放，雙擊或按 **適應視窗** 讓圖符合視窗，可切換直式／橫式，
  也能檢視產生的 Mermaid 原始碼。

## ▶ 播放：把流程當影片看

**▶ 播放** 會一幕一幕走過整張圖：鏡頭移到每個步驟、該步驟亮起、走過的箭頭被畫成「已走過」，
字幕說明誰做了什麼。已展示過的步驟維持半亮，留下軌跡。

- 順序：先總覽，再由上而下走主線（每個分岔都走正常情境：不是錯誤、不是回圈，
  `否則` 視為一般情境），接著把其他分支各自以簡短的「如果「…」→」播放，直到結束或接回
  已展示過的步驟。平行路徑會在匯合（join）前全部播完。
- 操作：⏮ ⏸ ⏭、點進度條跳轉、速度 1× / 1.5× / 0.75×，**Space** 暫停、**← / →** 上一幕／
  下一幕、**Esc** 停止。拖曳或縮放會自動暫停。
- 完全免費：每一幕都來自圖本身，不經過任何 LLM。

### ✨ 白話旁白（選用）

字幕是檔案裡的步驟標題，常常是工程用語。**✨ 白話旁白** 會請你本來就在用的 LLM CLI，
用你自己的訂閱，把它們改寫成沒有背景的人也聽得懂的話：

- `claude -p --model haiku`（Claude Code）或 `codex exec`（Codex）。worker 會優先挑目前正在
  Orca 中執行的 agent，否則用已安裝的 CLI（Claude 優先）。
- 每個流程只呼叫一次。worker 送出一張精簡表格（每個步驟或結果一行：id、角色、標題、
  條件；不含 spec 檔名、不含註記），在空的暫存資料夾裡執行 CLI，不給任何工具、設定、
  hooks、MCP server 或專案指示，並要求回傳一個 JSON 物件。用 Claude Haiku 處理 20 個步驟的
  流程約 2.5k tokens。
- 回答存在 plugin 的儲存空間，以該表格的雜湊為鍵：重播同一個流程不花任何費用；
  編輯某個步驟會產生新表格，但只有在你按下按鈕時才會重新詢問。
- **✨ 白話** 在旁白與原始標題之間切換；**↻** 重新改寫一次。

### 🔊 語音

播放器會把每句字幕念出來，念完（再停頓一小拍）才進入下一幕，所以節奏跟著語音走。
**🔊** 可關閉語音；旁邊的按鈕可在三種台灣華語聲音（曉臻、雲哲、曉雨）間切換。
速度 1.5× / 0.75× 也會同步加快或放慢語音。

- worker 用 [edge-tts](https://github.com/rany2/edge-tts)（Microsoft 的神經網路語音，免費、
  不需金鑰）為每句字幕產生一個 mp3：有安裝 `edge-tts` 指令就用它，否則透過 `uvx` 或
  `pipx run` 即時執行。每句約 1.5 秒、30 KB；播放一句時會預先抓取接下來兩句。
- 只有字幕文字會送到 Microsoft 的線上語音服務，其他一概不送。箭頭、括號、URL 路徑與
  HTTP 動詞不會被念出來。
- 每個 mp3 都存在 frame 的 IndexedDB，聽過一次的流程重播時完全不需要發出請求。
- 沒有 worker 或 edge-tts 時，會嘗試 frame 自己的語音合成（在 Linux 上常常沒有），
  再不行就以閱讀時間無聲播放，並說明原因。
- worker 一次只要求一句。某個聲音沒有回應時（Microsoft 的語音偶爾會拒絕服務幾分鐘），
  會重試兩次，接著改用另一個聲音念這句，並在兩分鐘內跳過原本的聲音。字幕下方會以白話
  說明發生了什麼，並提供按鈕切換成女聲或重試（若是瀏覽器擋住了聲音，則提供繼續播放的按鈕）。
- 在編輯器裡的每一次點擊都會解鎖聲音，所以就算動畫在按下按鈕一分鐘後才開始
  （等待分鏡寫好的期間），仍然能帶語音播放。

## 🎬 動畫：把流程變成解說卡通

**🎬 動畫** 為沒有背景的人重新講述整個流程：舞台上有角色（管理員小美、後台系統、寄信服務…），
道具在他們之間飛來飛去（裝著密碼的信封、登入用的通行證），畫面跳出來、對話泡泡、打勾或打叉，
同時有語音念出每一句。先演主線，再演最多三個「如果…」場景。每一幕都會標示它對應流程中的
哪個步驟，方便與流程圖對照檢查。

- LLM 只負責寫分鏡：一個小型 JSON 格式（角色表、場景，以及六種動作：enter / exit、
  screen、send、think、say、ok / fail，搭配固定的一組道具）。它絕不寫程式碼。`story.ts`
  檢查回答並丟掉任何超出格式的內容；`stage.ts` 用 `art.ts` 畫的角色與道具（純 SVG，
  沒有第三方美術素材）和 Web Animations API 把它演出來。
- 每個流程只用較強的模型呼叫一次：`claude -p --model sonnet`（或中等 effort 的 `codex exec`）。
  20 個步驟的管理員登入流程約需 30 秒、6k tokens。這比 panel 請求能等待的時間、也比 worker
  保證存活的時間還長，所以 worker 會把 CLI 啟動成獨立（detached）程序，寫入自己的資料夾，
  編輯器則每隔幾秒詢問一次，直到分鏡存好為止。
- 存在 plugin 的儲存空間，以流程的雜湊為鍵：重播不花費用；**↻** 會寫一份新的。
  操作：⏮ ⏸ ⏭、進度條、🔊、Space / ← / →，Esc 關閉。

worker 是唯一在 frame 之外執行程式碼的部分，因此本 plugin 為 `trusted-worker`，並申請
`storage:own`（儲存旁白）與 `agent:read`（得知正在執行哪個 agent）。未核准、或兩種 CLI
都沒有時，播放仍可使用原始字幕正常運作。

## 檔案結構

| 路徑 | 內容 |
| --- | --- |
| `editor/parse.ts` | `.activity` → 語法樹（絕不丟出例外；錯誤的行變成警告） |
| `editor/graph.ts` | 流程圖模型，播放器、旁白、分鏡都讀它 |
| `editor/to-mermaid.ts` | 語法樹 → 流程圖模型、Mermaid flowchart 文字、註記、角色圖例 |
| `editor/protocol.ts` | 編輯器 ↔ worker 的契約：請求、保存的紀錄、storage key、聲音清單 |
| `editor/llm.ts` | 旁白與分鏡共用：表格欄位、從回答中取出 JSON |
| `editor/main.ts` | 組裝編輯器、切換畫面（流程圖、原始碼、動畫） |
| `editor/ui/` | 編輯器的各部件：`viewport`（平移縮放）、`player`、`voice`、`narration`、`anim-panel`、`side-panel`、`mermaid`（載入器）、`styles`、`prefs`、`dom` |
| `editor/sync.ts` | 從 Orca 讀取文件（`orca.document.session()`，唯讀） |
| `editor/tour.ts` | 流程圖 → 播放器用的有序場景 |
| `editor/narrate.ts` | 旁白 prompt 與回答解析 |
| `editor/story.ts` | 分鏡格式、編劇 prompt、驗證 |
| `editor/stage.ts` | 在 SVG 舞台上演出分鏡 |
| `editor/art.ts` | 卡通的角色與道具（SVG） |
| `editor/speech.ts` | 朗讀字幕：worker mp3、IndexedDB 快取、瀏覽器語音備援 |
| `worker/main.ts` | 註冊 worker 的三個請求 |
| `worker/agents.ts` | 每個 LLM CLI 一個 `AgentRunner`（`claude -p`、`codex exec`），並挑選要用哪個 |
| `worker/story-job.ts` | 分鏡以背景程序執行，可以撐過單次請求的時限 |
| `worker/speech.ts` | `edge-tts`，一次一句，含重試與備用聲音 |
| `worker/process.ts` | 尋找與執行 CLI |
| `worker/node.d.ts` | worker 用到的少數 Node 型別，因此不需要 `node_modules` |
| `vendor/mermaid.min.js` | Mermaid 12.4.1，未修改的 IIFE build（MIT，見 `vendor/mermaid.LICENSE`） |
| `vendor/elk/` | @mermaid-js/layout-elk 1.0.2（MIT）與 elkjs（EPL-2.0），見 `vendor/elk/NOTICE` |
| `samples/` | 每種寫法各一個檔案，用來試用編輯器 |

frame 沒有網路，所以 Mermaid 內建在 plugin 中，並以 classic script 載入
（它會設定 `globalThis.mermaid`）。其中包含 lodash 的 `Function("return this")` 備援程式，
只有在缺少 `globalThis` 時才會執行，因此在 frame 中永遠不會執行。

## 開發

```sh
orca plugin test plugins/aibdd-activity-preview --json
orca plugin check plugins/aibdd-activity-preview --json
orca plugin validate plugins/aibdd-activity-preview --json
npx -p typescript tsc -p plugins/aibdd-activity-preview --noEmit
orca plugin dev watch plugins/aibdd-activity-preview --json   # 需要你的核准（trusted-worker）
orca plugin shot local.aibdd-activity-preview --editor plugins/aibdd-activity-preview/samples/strict-v7.activity --json
```
