# 補兩條伺服器測試：摘要忙碌 409、轉錄失敗清暫存

Date: 2026-12-13
Workflow Mode: plan
Tier: 1
Status: approved
Last reviewed: 2026-12-13

---

# Task Summary

BACKLOG B-9 與 B-10。使用者 2026-12-13 原話：「可以往下一步做」（回覆「下一步補兩條伺服器測試：摘要進行中又送第二份應被擋下；轉錄失敗時上傳的暫存錄音也要被刪掉」）。

- B-9：`/summary` 處理中再送一份應回 409（`server.mjs` 的 `busy`）。目前只有 `/transcribe` 的 409 有測試。
- B-10：轉錄程式失敗（不是取消）時，`audio.mjs` 的 `transcribeUpload` finally 仍要刪掉上傳暫存檔與資料夾，回應是 `{error}` 行。目前只測了成功與取消。

# Scope

只加測試，預期對現有程式直接通過；不改 `server.mjs`、`audio.mjs`。若測試揭露真的 bug：先停下回報使用者，不順手修。

# Test Strategy

- B-9 加在 `tests/summary-server.test.mjs`：沿用檔內的 `hold` 機制讓第一份摘要卡在假模型，第二份 POST 應 409；放掉第一份後服務仍可用。
- B-10 加在 `tests/audio-upload.test.mjs`：注入的 run 丟出非取消錯誤；NDJSON 最後一行是 `{error}`；上傳暫存資料夾已不存在；下一份上傳 200。
- 正對照（各自植入後要紅，做完 `git checkout --` 還原）：B-9 把 `/summary` 的 `if(busy)` 409 判斷拿掉；B-10 把 `audio.mjs` finally 裡刪檔那段拿掉。
- 驗收：`node --test --test-timeout=30000 tests/*.test.mjs` → # fail 0（現在 55 項，加完 57）；`npm run test:browser` 仍 10 pass。

# Documentation Updates Required

- `docs/architecture.md` 規則表 409 與暫存清理兩列（拿掉「沒有測試（B-9）」「沒有測試（B-10）」）。
- BACKLOG：B-9、B-10 整條搬到 `BACKLOG-archive.md` 改 done。
- `.claude/verify.json` node 步驟的 expect 計數、`CLAUDE.md` 若有寫計數一併更新。

# Current Handoff State

Verify: `node --test --test-timeout=30000 tests/*.test.mjs` -> # tests 58, # fail 0

Completed:
- 2026-12-13：git 與 GitHub 私人 repo、測試拆檔與 pytest、文件重排、models/ 搬遷（docs/archive/2026-12-13-reorganize-docs-tests.md）；瀏覽器測試 tests/browser/（B-1，已合併 main 2cd16cd）。
- 2026-12-13：B-9、B-10 測試加上（58 項全過；review 指出收完內容後那道 409 沒測到，補一條，拿掉它會紅）；正對照：拿掉 /summary 兩處 busy 409 → B-9 紅；拿掉 audio.mjs finally 刪檔 → 含 B-10 三條紅；還原後全綠。architecture、BACKLOG、verify.json 已更新。

Next:
- Gate 4 review 已做（SHOULD 已補測試，NIT 已處理）並 commit；合併 main 並 push 前先問使用者；合併後計畫搬 docs/archive/、CLAUDE.md 現況與 docs/README.md 一併更新。

Blockers:
- none。使用者自己會用 /deletes 核准刪除 runs/uv-cache（3.5 GB 套件快取），不要另外刪。

注意事項（這台機器）：
- Node 測試要用 `tests/*.test.mjs` 列檔，傳 `tests/` 目錄會被刪檔守衛拒絕；含刪暫存的新測試檔要先 commit 才能跑（守衛只放行已提交的腳本）。
- commit 有 review 閘門：測試或程式碼改動先送 reviewer，再 commit；分支上的 WIP commit 可標 `[no-review]` 並在訊息寫明合併前會審。
- 瀏覽器測試只用 Firefox（Chromium 會鎖 Windows 帳號）。
