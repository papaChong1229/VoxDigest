# BACKLOG

只放還沒做完的事。id 只增不重用；做完或作廢的條目改狀態。

| id | 狀態 | 線 | 事項 | 排在哪 / 觸發條件 | 出處 |
|---|---|---|---|---|---|
| B-1 | done | 測試 | 瀏覽器端沒有自動測試：用 Playwright 走「選音檔 → 逐字稿 → 摘要 → 下載 → 再匯入」，轉錄與模型用替身，含 390 px 窄螢幕 | 2026-12-13 完成：tests/browser/ui.test.mjs | 2026-12-13-reorganize-docs-tests |
| B-2 | open | 測試 | `start-qwen.mjs` 啟動流程（模型就緒才開 8765、埠被占用、Ctrl+C 一起停）沒有自動測試 | 改到 start-qwen.mjs 時一起補 | 2026-12-13-reorganize-docs-tests |
| B-3 | open | 轉錄 | `--nano` 模式沒在 RTX 5090 驗證過 | 要用 nano 前 | runbook「轉錄環境與命令列測試」 |
| B-4 | open | 轉錄 | 每 180 秒硬切可能切斷詞；重疊語音與短插話容易分錯講者 | 要改善講者正確率時；需有標註資料才量得出來 | codex-log「完整 ASR 驗證」 |
| B-5 | open | 品質 | 私人錄音沒有人工逐字真值，品質只在公開樣本量過；需要一段有標註的自家會議樣本 | 要宣稱真實會議品質前 | archive/2026-12-13-codex-development-history.md「實錄驗收」 |
| B-6 | open | 摘要 | 中途取消時各推論引擎是否立刻停止 GPU 運算沒逐一確認；Basalt 未驗證 | 換用其他引擎時 | runbook「改用其他本機摘要服務」 |
| B-7 | open | 術語 | 英文雙詞與縮寫相似的術語候選沒評估精確率 | 使用者回報誤報多時 | codex-log「辨識品質實驗」 |
| B-8 | open | 整理 | `runs/before-*` 是導入 git 前的手動備份，帳本仍引用 `runs/before-goal/transcribe.py`；已收進 git，日後可決定是否刪除 | 使用者開口才做 | 2026-12-13-reorganize-docs-tests |
| B-9 | open | 測試 | 摘要進行中再送一份 `/summary` 應回 409，沒有測試 | 改到 server.mjs 的忙碌判斷時 | 2026-12-13 review |
| B-10 | open | 測試 | 轉錄程式失敗（非取消）時上傳暫存檔是否刪除，沒有測試 | 改到 audio.mjs 時 | 2026-12-13 review |
| B-11 | open | 測試 | `start.mjs`、`bench.mjs`、`asr-score.mjs` 沒有自動測試 | 改到這三支時 | 2026-12-13 review |
| B-12 | open | 介面 | 開著逐字稿時「匯入已有逐字稿」按鈕被藏起來，要重新整理頁面才能匯入另一份 | 使用者覺得不便時 | 2026-12-13 瀏覽器測試 |
