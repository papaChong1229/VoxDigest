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

- `node --test --test-timeout=30000 tests/*.test.mjs` → 55 passed
- `.venv/Scripts/python.exe -m pytest` → 18 passed
- 啟動冒煙：`start-qwen.mjs` 就緒、/models 列出 Qwen4、/summary 用範例回 200

# Current Handoff State

Verify: `node --test --test-timeout=30000 tests/*.test.mjs` -> # fail 0（55 tests）；`.venv/Scripts/python.exe -m pytest -rs` -> 18 passed

Completed:
- git 起點 commit 已推到 GitHub 私人 repo（main = 76c572a）。
- 測試：Node 拆成 7 檔 55 項、Python 走 pytest 18 項；原 83 個斷言都有對應，9 個植入錯誤全被抓到。
- models/ 搬遷：start-qwen.mjs 實際啟動、/summary 範例 4 項正確、holdout 錄音經 /transcribe 產出 67 段。
- 文件重排、plan.md 拆成實驗紀錄與封存歷程、verify 清單與 skill。
- Gate 4：codex + reviewer 兩路審查，findings 已修（e984b3c），codex 複審的剩餘項（.gitignore 放行範圍、詞庫生命週期合成單一測試、逾時、verify 命令）已修。

Next:
- 等使用者同意合併 main 並 push。
- 下一條線：瀏覽器端自動測試（B-1）。

Blockers:
- 等使用者：README 備份說明那句改寫（超出「只修連結」）是否同意；uv 下載快取刪除待 /deletes 核准。

# Handoff History

## 2026-12-13 round 1
- Reconcile: 舊 Next「review → 修 findings → 冒煙 → 合併」：review 與修正、冒煙完成；合併待使用者。
- Completed: 測試、文件、models/ 搬遷與驗證。
