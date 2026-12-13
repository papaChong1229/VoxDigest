# runs/：實驗紀錄與證據

這裡是實驗的輸入、輸出與重跑腳本。帳本 [docs/experiments/registry.jsonl](../docs/experiments/registry.jsonl) 用 `runs/...` 路徑引用這些檔，所以檔名與位置不改；新的輸出寫成新檔，不覆寫。

**啟動 VoxDigest 不需要這個資料夾**：摘要引擎與模型權重在 `models/`（2026-12-13 前在 `runs/b12977`、`runs/qwen-packs/`）。

git 只追蹤這裡的腳本（`*.py`、`*.mjs`、`qwen4.jinja`）、`before-*/`、`quality/` 與 `lexicon/` 的程式；資料、錄音、模型輸出不進 git（可能含授權資料或私人內容）。

| 內容 | 用途 | 對應實驗 |
|---|---|---|
| `cv*`、`mixed*`、`meeting*`、`dialogue*`、`ref.json`、`map.json`、`*.wav` | 四份公開樣本的參考答案、講者對照與轉錄輸出 | `2026-12-13-asr` |
| `asr_check.py`、`verify_asr.py`、`fetch_cv.py`、`media.py`、`media_info.py`、`meeting.py`、`mixed.py`、`dialogue.py`、`community.py`、`check_hf.py` | 下載與組合公開樣本、跑轉錄驗證 | `2026-12-13-asr` |
| `media/` | 下載的公開資料集原檔（AISHELL-4 片段等） | `2026-12-13-asr` |
| `quality/` | 字形對齊、四路解碼、Qwen 校對的比較；`before.py` 是改動前的轉錄程式 | `2026-12-13-alignment`、`-beam4`、`-proof` |
| `lexicon/` | 術語建議的正反例與評分，含當時程式的副本 | `2026-12-13-terms`、`-regional` |
| `*-benchmark.json`、`*-key.json`、`*-measure.log`、`*-heldout.log`、`anonymous.json`、`order.json`、`blind-*.json`、`qwen4.jinja`、`measure.mjs`、`heldout.mjs`、`candidate.mjs`、`blind-set.mjs` | Qwen4 量化版本比較與盲評 | `2026-12-13-summary-screen`、`-followup` |
| `b12977.json`、`llama-release.json`、`llama_release.py`、`llama_local.py`、`download_pack.py`、`packs.py`、`list_klx.py`、`check_packs.py`、`shards.py`、`weights.py` | 下載並核對 llama.cpp 與權重的 SHA-256（腳本裡的舊路徑指向 `runs/b12977`、`runs/qwen-packs`） | `2026-12-13-summary-screen` |
| `<uuid>.json` | `bench.mjs` 每次執行的紀錄 | `2026-12-13-strata-smoke` 等 |
| `live-*.json`、`*-meeting.json`、`*-correction.json`、`prompt-*.json`、`*.mjs` 的 UI 檢查腳本 | 核對頁與摘要提示詞的開發測試 | codex-log「核對頁與最終回歸」 |
| `before-goal/`、`before-gui/`、`before-personal/` | 導入 git 前，三次大改動之前的手動備份 | 見 BACKLOG B-8 |
| `strata-check/` | Strata 更新檢查的元件目錄（runbook 的命令會用到） | 無 |
