# 整理 codex 留下的文件、測試與 runs/

Date: 2026-12-13
Workflow Mode: plan
Tier: 3
Status: approved
Last reviewed: 2026-12-13

---

# Task Summary

VoxDigest 原本由 codex 開發：沒有 git（靠 `runs/before-*` 手動備份）、Node 測試是一支 250 行的斷言腳本、`docs/plan.md` 混雜流水帳與實驗結果、`runs/` 23 GB 同時放啟動必需的引擎與權重、實驗證據、備份與套件快取。使用者要求照我們的方式整理，並建 GitHub 私人 repo。

# Goal

- 有 git 與 GitHub 私人 repo，現狀存成起點 commit。
- 測試按功能拆檔，Node 用 node:test、Python 用 pytest，檢查內容不減。
- 文件分層：CLAUDE.md、docs 入口、架構、runbook、實驗索引、BACKLOG。
- 啟動必需的檔案移出 `runs/`，`runs/` 只剩實驗證據並有索引。

# Scope

In scope: git 與 repo、測試改寫、文件重排、`models/` 搬遷與 `start-qwen.mjs` 路徑、verify 清單與 skill、刪 uv 下載快取（等使用者核准）。

Out of scope: 原始碼搬進 `src/`、程式行為改動、新測試（瀏覽器端測試列 B-1）、帳本既有條目改寫。

# Decisions（使用者 2026-12-13 回覆）

1. GitHub 私人 repo。
2. 測試照建議：node:test 按功能拆檔、pytest、修暫存檔、verify 清單。
3. 文件照建議。
4. `runs/` 一起整理（使用者原本不知道裡面有啟動必需的檔案）。

設計取捨：帳本用 `runs/...` 路徑引用證據且只追加，所以證據檔原地不動、只搬出 `models/` 與刪快取；腳本與舊備份原地納入 git。

# Risks

| Risk | Impact | Mitigation |
|---|---|---|
| 測試改寫時漏掉檢查 | 回歸沒被抓到 | 斷言數 83 → 95；七個植入錯誤新舊測試都抓到 |
| 模型搬家後啟動失敗 | 使用者雙擊後打不開 | 實際啟動 `start-qwen.mjs` 並跑一次摘要 |
| 私人資料進 git | 推上 GitHub 抹不掉 | `.gitignore` 排除 data/、models/、output/、runs 資料；commit 前看 `git status` |

# Test Strategy

- `node --test tests/*.test.mjs` → 61 passed
- `.venv/Scripts/python.exe -m pytest` → 18 passed
- 啟動冒煙：`start-qwen.mjs` 就緒、/models 列出 Qwen4、/summary 用範例回 200

# Current Handoff State

Verify: `node --test tests/*.test.mjs` -> # fail 0（61 tests）

Completed:
- git 起點 commit 已推到 GitHub 私人 repo（main）。
- 測試改寫、pytest、models/ 搬遷、runs 腳本納管、文件重排（分支 chore/reorganize-docs-tests）。

Next:
- Gate 4 review → 修 findings → 啟動冒煙測試 → 合併 main 並 push。
- uv 下載快取刪除等使用者 /deletes 核准。

Blockers:
- none
