# VoxDigest

單機會議整理工具：瀏覽器上傳錄音 → 本機轉成帶時間、講者的繁中逐字稿（Cohere 2 + pyannote）→ 本機 Qwen4 整理決議、待辦、未決、重點並指回原文。使用者是個人在自己的 Windows 機器（RTX 5090）上用；原本由 codex 開發，2026-12-13 起改用 git 與這份規則。

## 先讀

- 改程式前：[docs/architecture.md](docs/architecture.md)（模組、資料流、每條規則由哪個測試擋）。
- 現況與下一步：[docs/plans/BACKLOG.md](docs/plans/BACKLOG.md)；進行中的計畫在 `docs/plans/`。
- 環境、啟動、換模型服務：[docs/runbook.md](docs/runbook.md)。
- 引用或推翻實驗結論前：[docs/experiments/README.md](docs/experiments/README.md)。
- 文件總表與代號反查：[docs/README.md](docs/README.md)。
- 加新測試或改驗證流程前先讀 `~/.claude/refs/verification.md`；改到哪跑哪段看 [.claude/verify.json](.claude/verify.json)（verify skill 在 `.claude/skills/verify/`）。

## 結構

- 根目錄：使用者雙擊的 `start-qwen.bat`、`start.bat`，與 README、LICENSE、CLAUDE.md、AGENTS.md、依賴清單、測試設定；程式不放這裡。
- `app/`：程式本體（`server.mjs`、`core.mjs`、`meeting.mjs`、`audio.mjs`、`terms.mjs`、`ui.js`、`index.html`、`workspace.css`、`transcribe.py`、`terminology.py`、`glossary.json`）與兩個 `.bat` 執行的 `start-qwen.mjs`、`start.mjs`。`.bat` 先切到根目錄，所以 `start-qwen.mjs` 裡 `models/`、`.venv/` 是相對根目錄；`server.mjs`、`audio.mjs` 用 `import.meta.url` 往上一層找 `data/`、`.venv/`。
- `tools/`：模型評估（`bench.mjs`、`asr-score.mjs`、`score.mjs`），從根目錄執行，`bench.mjs` 寫到 `runs/`。
- `tests/`：Node 內建測試（`*.test.mjs`）、pytest（`test_transcribe.py`）、瀏覽器測試（`browser/`，Playwright Firefox）。
- `models/`（不進 git）：`llama.cpp-b12977/` 引擎與 `qwen4-KLX-IQ1_S/` 權重，啟動必需，約 19 GB。
- `runs/`：實驗證據與重跑腳本，git 只追蹤腳本；見 [runs/README.md](runs/README.md)。
- `data/`（不進 git）：使用者個人詞庫 `personal-glossary.json` 與私人測試錄音。

## 規則

- 只連 127.0.0.1，錄音、逐字稿、詞庫不送任何外部服務（含 review、網查時貼的內容），因為都是私人會議內容。伺服器端的外部 Origin 403 由三個 HTTP 測試檔擋。
- `data/`、`models/`、`runs/` 的資料與 `output/` 不進 git，因為含私人錄音、授權資料或大檔；改 `.gitignore` 時確認 `git status` 沒冒出這些。
- 轉錄的 `raw` 保留模型原字，無法定位的字標「未辨識」，不硬派講者；摘要來源必須指回原始段落編號。這兩條是產品的核心承諾，由 `tests/test_transcribe.py`、`tests/summary-*.test.mjs` 與 `tests/meeting-batching.test.mjs` 擋。
- 實驗帳本 `docs/experiments/registry.jsonl` 只追加；它引用的 `runs/...` 檔不搬、不覆寫，因為帳本靠路徑找證據。
- Python 只用專案 `.venv`（Python 3.12，uv 管理）：`uv pip install --python .venv/Scripts/python.exe ...`，不裝進全域。開發工具記在 `requirements-dev.txt`。
- 執行期不用框架、不需要 npm install：Node 22 內建功能即可，因為使用者只需雙擊 `start-qwen.bat`。npm 只裝測試用的 Playwright（devDependency）。
- 瀏覽器測試只用 Firefox，不用 Chromium，因為全新的 Chromium 設定檔會探測 Windows 密碼、累積登入失敗而鎖帳號。
- 根目錄 `README.md` 是開源專案首頁：簡介、需求、安裝、使用、專案結構、測試指令；模組細節與實驗數字放 `docs/`，README 只連過去。

## 測試

```bash
node --test --test-timeout=30000 tests/*.test.mjs   # 約 2 秒，# fail 0
npm run test:browser                                 # 瀏覽器測試，約 15 秒（改到介面或伺服器才跑）
.venv/Scripts/python.exe -m pytest -rs                # 18 項，約 4 秒（序列跑，原因見 pytest.ini；缺 FFmpeg 會略過 1 項，不算通過）
```

- Node 測試要用 `tests/*.test.mjs` 列出檔案，不要傳 `tests/` 目錄：這台機器的刪檔守衛讀不到目錄參數，會整條拒絕。
- 需要 GPU 與模型的驗證（實際轉錄、實際摘要、`start-qwen.bat` 啟動）不自動跑，步驟在 verify skill 的手動段。

## 環境陷阱

- 預設入口 18458 是 llama.cpp，8765 是網頁；8765 被占用通常是已經開著一份。
- Hugging Face 模型走離線快取（`HF_HUB_OFFLINE=1`），換電腦或帳號要重新確認 Community-1 授權與快取。
- codex 用的 Windows shell 備援寫在 [AGENTS.md](AGENTS.md)。

## 現況

- 2026-12-13 完成文件、測試、`runs/` 整理（[docs/archive/2026-12-13-reorganize-docs-tests.md](docs/archive/2026-12-13-reorganize-docs-tests.md)）。
- 2026-12-13 補上瀏覽器端自動測試（B-1）。
- 2026-12-13 補上摘要忙碌 409 與轉錄失敗清暫存的伺服器測試（B-9、B-10，[docs/archive/2026-12-13-server-busy-cleanup-tests.md](docs/archive/2026-12-13-server-busy-cleanup-tests.md)）。
- 2026-12-14 README 改成開源專案首頁、加 Apache-2.0 授權；程式搬進 `app/`、評估工具搬進 `tools/`，刪掉 `runs/before-gui`、`runs/before-personal`（B-8）。
- 沒有進行中的計畫；下一步看 BACKLOG。
