# VoxDigest 文件入口

每份文件一行，寫「什麼時候讀」。專案首頁（簡介、安裝、使用、專案結構）在根目錄 [README.md](../README.md)；給 agent 的規則在 [CLAUDE.md](../CLAUDE.md)。

| 文件 | 什麼時候讀 |
|---|---|
| [architecture.md](architecture.md) | 要改程式前：各模組怎麼串、資料怎麼流、哪些規則由哪條測試擋 |
| [runbook.md](runbook.md) | 重建環境、啟動失敗、換用其他本機摘要服務、跑測試或模型評估 |
| [plans/BACKLOG.md](plans/BACKLOG.md) | 想知道還有什麼沒做、下一步做什麼；做完的在 [plans/BACKLOG-archive.md](plans/BACKLOG-archive.md) |
| [plans/](plans/) | 進行中的工作計畫，交棒狀態寫在各計畫的 Current Handoff State |
| [archive/2026-12-13-reorganize-docs-tests.md](archive/2026-12-13-reorganize-docs-tests.md) | 2026-12-13 整理 codex 遺留文件、測試與 runs/ 的計畫與決定（已完成） |
| [archive/2026-12-13-server-busy-cleanup-tests.md](archive/2026-12-13-server-busy-cleanup-tests.md) | 2026-12-13 補摘要忙碌 409 與轉錄失敗清暫存的伺服器測試（B-9、B-10，已完成） |
| [experiments/README.md](experiments/README.md) | 要引用某個實驗結論、或開新實驗前，先看已經測過什麼 |
| [experiments/2026-12-13-codex-log.md](experiments/2026-12-13-codex-log.md) | 要查某個結論的完整測試條件與數字（codex 開發期間的原始紀錄，只讀） |
| [archive/](archive/) | 已完成的計畫，與 codex 開發期間的歷程紀錄 |
| [plan.md](plan.md) | 不用讀：舊路徑的轉址頁，留著讓實驗帳本的引用找得到 |
| [../runs/README.md](../runs/README.md) | 要找實驗證據檔、重跑舊實驗 |

## 代號反查

| 代號 | 正本 | 反查 |
|---|---|---|
| `B-n`（待辦） | [plans/BACKLOG.md](plans/BACKLOG.md) | `rg -n "B-12\b" docs CLAUDE.md` |
| `2026-12-13-xxx`（實驗 id） | [experiments/registry.jsonl](experiments/registry.jsonl)，一行一筆、只追加 | `rg -n "2026-12-13-asr" docs` |
| 計畫檔名 | [plans/](plans/)、完成後在 [archive/](archive/) | `rg -n "<檔名>" docs` |
