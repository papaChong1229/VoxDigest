# BACKLOG archive

做完或作廢的條目，從 [BACKLOG.md](BACKLOG.md) 原文搬來。

| id | 狀態 | 線 | 事項 | 排在哪 / 觸發條件 | 出處 |
|---|---|---|---|---|---|
| B-1 | done | 測試 | 瀏覽器端沒有自動測試：用 Playwright 走「選音檔 → 逐字稿 → 摘要 → 下載 → 再匯入」，轉錄與模型用替身，含 390 px 窄螢幕 | 2026-12-13 完成：tests/browser/ui.test.mjs | 2026-12-13-reorganize-docs-tests |
| B-8 | done | 整理 | `runs/before-*` 是導入 git 前的手動備份，帳本仍引用 `runs/before-goal/transcribe.py`；已收進 git，日後可決定是否刪除 | 2026-12-14 刪除 `before-gui/`、`before-personal/`；`before-goal/` 被帳本引用，保留 | 2026-12-13-reorganize-docs-tests |
| B-9 | done | 測試 | 摘要進行中再送一份 `/summary` 應回 409，沒有測試 | 2026-12-13 完成：tests/summary-server.test.mjs | 2026-12-13 review |
| B-10 | done | 測試 | 轉錄程式失敗（非取消）時上傳暫存檔是否刪除，沒有測試 | 2026-12-13 完成：tests/audio-upload.test.mjs | 2026-12-13 review |
