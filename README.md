# VoxDigest

**本機執行的繁體中文會議整理工具：錄音 → 帶時間與講者的逐字稿 → 決議、待辦、未決事項與重點，每一項都能點回原文核對。**

> **English summary.** VoxDigest is a fully local meeting assistant for Traditional Chinese (Taiwan). Drop a recording into the browser; it produces a timestamped, speaker-labelled transcript (Cohere Transcribe 2 + pyannote Community-1) and a structured digest — decisions, action items, open questions, key points — from a local LLM (Qwen4 via llama.cpp). Every digest item cites the transcript segments it came from, so you can jump back to the audio and check. Nothing leaves `127.0.0.1`.

## 為什麼做這個

會議錄音多半是不能上雲的內容，但現成的轉錄加摘要服務幾乎都要上傳。VoxDigest 把整條流程放在自己的電腦上，並且守兩條原則：

- **不編造**：轉錄保留模型原字；時間或講者對不上的字標「未辨識」，不硬派給隔壁的講者。
- **可查證**：摘要裡每一條決議、待辦都附來源段落，點下去就跳到原音那一秒。

## 功能

- 拖入錄音（MP3、M4A、WAV、FLAC、OGG、AAC、MP4、WebM，最大 2 GiB），畫面即時顯示讀取、轉錄、分講者、整理重點的進度
- 字詞層級時間對齊，輸出臺灣繁體（OpenCC s2tw），原始字形另外保留
- 講者分離，講者以編號區分（不辨認真名）
- 長會議自動分批整理再合併，來源編號一路換算回原始段落
- 中英夾雜的技術術語核對：內建詞庫 + 個人詞庫，只提建議、由你勾選才套用
- 逐字稿搜尋、依講者篩選、點時間回聽
- 匯出完整紀錄（JSON，可再匯入接著看）或純文字（TXT）
- 可改接其他相容 OpenAI `/v1/chat/completions` 的本機推論服務

## 運作方式

```
瀏覽器 (index.html / ui.js)
   │  上傳錄音
   ▼
server.mjs ──► audio.mjs ──► transcribe.py
   │                         FFmpeg → Cohere Transcribe 2（每 180 秒一塊）
   │                         → CTC 時間對齊 → pyannote 分講者 → 術語核對建議
   │  逐字稿
   ▼
meeting.mjs ──► core.mjs ──► 本機 llama.cpp（Qwen4）
                分批整理、合併，每項附來源段落
```

各模組的細節與每條規則由哪個測試保護，見 [docs/architecture.md](docs/architecture.md)。

## 系統需求

| 項目 | 說明 |
|---|---|
| 作業系統 | Windows（啟動檔是 `.bat`；核心程式本身是 Node 與 Python） |
| GPU | NVIDIA CUDA GPU。目前只在 RTX 5090 上驗證過 |
| Node.js | 22 以上。執行期不需要 `npm install` |
| Python | 3.12，建議用 [uv](https://github.com/astral-sh/uv) 建立專案內的 `.venv` |
| FFmpeg | 要能從命令列執行 |
| 模型 | [Cohere Transcribe 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0)、[pyannote Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1)（需在 Hugging Face 同意使用條款）、llama.cpp b12977 CUDA 版與 Qwen4 35B-A3B KLX-IQ1_S 權重 |

## 安裝

```bash
git clone https://github.com/papaChong1229/VoxDigest.git
cd VoxDigest

# Python 環境（只裝在專案 .venv）
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -r requirements.txt --torch-backend=auto
.venv/Scripts/python.exe -c "import torch; print(torch.cuda.is_available())"
```

接著：

1. 在 Hugging Face 取得 Cohere Transcribe 2 與 pyannote Community-1 的存取權並登入，第一次轉錄會下載到本機快取。快取完成後可設 `HF_HUB_OFFLINE=1` 完全離線執行。不要把 token 放進專案。
2. 把 llama.cpp b12977 Windows CUDA 版整個資料夾放到 `models/llama.cpp-b12977/`，Qwen4 權重放到 `models/qwen4-KLX-IQ1_S/`。版本與來源見[本機摘要與量化驗收](docs/experiments/2026-12-13-codex-log.md#本機摘要與量化驗收)。

完整步驟與排錯見 [docs/runbook.md](docs/runbook.md)。

## 使用

雙擊 [start-qwen.bat](start-qwen.bat)。它會先在 `127.0.0.1:18458` 載入摘要模型，就緒後開啟 [127.0.0.1:8765](http://127.0.0.1:8765)。**請保留啟動視窗**；結束時在視窗按 `Ctrl+C`，網頁與模型會一起停止。

> `start.bat` 只供已另行啟動摘要服務時使用（見 runbook「改用其他本機摘要服務」）。直接開啟 `index.html` 無法執行轉錄與摘要。

### 整理一場會議

1. **匯入錄音**　按「選擇音檔」或直接拖入錄音。一次一份。
2. **等候處理**　逐字稿出現後就能先閱讀，摘要會自動接著跑。
3. **回聽核對**　搜尋逐字稿或依講者篩選。點逐字稿時間或重點下方的來源時間，可跳到原音核對。長會議可展開「依時間查看分段筆記」，確認被精簡的細節和後續更正。
4. **下載紀錄**　換檔、重新整理頁面或關閉瀏覽器前，先按「下載完整紀錄」。會議內容沒有自動存檔。

### 下次怎麼接著看

| 想做的事 | 操作 |
|---|---|
| 保留逐字稿、時間、講者、重點與已套用的校正 | 「下載完整紀錄」取得 JSON |
| 還原上次的會議 | 在首頁按「匯入已有逐字稿」，選擇下載的 JSON |
| 還原後回聽 | 按「附加錄音回聽」，選擇原始錄音。JSON 不含音檔，請另行保留 |
| 用記事本閱讀 | 「匯出文字檔」取得 TXT。重新匯入 TXT 時只會按行讀取文字 |
| 先試用功能 | 在首頁按「查看範例會議」，再按「整理重點」 |

### 記住常用術語

從右上角「個人詞庫」新增詞條，或在「術語核對」按「加入詞庫」。例如原詞填 `VRAN`、正確用詞填 `VRAM`，提示詞可填「顯卡、模型」。儲存後，符合條件的詞會出現在目前與之後匯入的會議中，等你確認。

**要修改這次的逐字稿**，請展開「術語核對」，點時間回聽，勾選建議，再按「套用並重新整理重點」。摘要成功後才更新逐字稿與重點。要還原時，取消勾選並再次套用，記得重新下載完整紀錄。

個人詞庫存在本機 `data/personal-glossary.json`，第一次儲存才建立，只存原詞、正確用詞、提示詞與版本號，不存錄音或逐字稿。最多 1,000 筆，原詞不區分英文大小寫；選填的提示詞須至少有一個出現在同段原詞前後各 48 個字元內才會比對成功。刪除詞條不會撤銷已套用的校正。若另一個分頁已修改詞庫，關閉詞庫視窗再開啟即可載入最新版本。

### 常見問題

| 遇到的情況 | 處理方式 |
|---|---|
| 瀏覽器沒自動開啟 | 等啟動視窗顯示 VoxDigest 網址，再開啟 [127.0.0.1:8765](http://127.0.0.1:8765)。若視窗顯示錯誤，見[啟動前檢查](docs/runbook.md#啟動前檢查) |
| 顯示埠已占用 | 通常是已經開著一份，直接開啟工作區，勿重複啟動 |
| 有逐字稿但沒有摘要 | 先按「下載逐字稿」備份。檢查右上角模型狀態，必要時按「重新連線」，再按「整理重點」。不必重新轉錄 |
| 講者顯示「未辨識」或文字帶虛線 | 表示部分字詞無法可靠歸屬。勾選「逐段顯示時間」或展開「核對辨識原文」回聽 |
| 有逐字稿但無法播放 | 確認已附加同一場錄音，且瀏覽器支援其格式。可改附時間軸相同的 MP3 或 WAV |

請核對重要決議、數字、負責人和期限，尤其是多人同時說話的段落。

## 隱私

- 網頁服務與模型服務只聽 `127.0.0.1`；帶外部 `Origin` 的請求一律拒絕（403），頁面本身不連外。
- 上傳的錄音只寫進系統暫存目錄，轉錄成功、失敗或取消後都會刪除。
- 會議內容不自動存檔，只有你按下載才會留下檔案。

## 專案結構

```
VoxDigest/
├── start-qwen.bat          預設入口：啟動 llama.cpp + Qwen4，就緒後開網頁（雙擊這個）
├── start.bat               只啟動網頁，接已在跑的其他本機推論服務
├── app/                    程式本體
│   ├── start-qwen.mjs / start.mjs   兩個啟動檔實際執行的程式
│   ├── server.mjs          HTTP 伺服器（/transcribe、/summary、/dictionary），擋外部 Origin
│   ├── audio.mjs           上傳串流寫暫存檔、呼叫 transcribe.py、回傳進度
│   ├── meeting.mjs         長逐字稿分批整理、合併，換算來源段落編號
│   ├── core.mjs            呼叫 /v1/chat/completions，檢查模型名稱與截斷
│   ├── terms.mjs           個人詞庫比對（瀏覽器與伺服器共用）
│   ├── index.html / ui.js / workspace.css   網頁介面
│   ├── transcribe.py       轉錄、時間對齊、講者分配
│   ├── terminology.py      依 glossary.json 產生術語核對建議
│   └── glossary.json       內建術語詞庫
├── tools/                  模型評估工具（日常使用不需要）
│   ├── bench.mjs           摘要模型評估（合成會議）
│   └── asr-score.mjs / score.mjs   轉錄評分（CER、講者中點命中）
├── requirements.txt        Python 執行期依賴
├── requirements-dev.txt    另加 pytest
├── tests/
│   ├── *.test.mjs          Node 內建測試：上傳、摘要、分批、詞庫、評分
│   ├── test_transcribe.py  pytest：對齊、講者分配、術語建議
│   └── browser/            Playwright（Firefox）實際操作網頁
├── docs/
│   ├── architecture.md     模組、資料流、規則與保護它的測試
│   ├── runbook.md          安裝、維護、換模型服務、評估指令
│   ├── experiments/        實驗帳本與結論
│   └── plans/              待辦（BACKLOG）與進行中的計畫
├── runs/                   實驗紀錄與重跑腳本（證據資料不進 git）
├── models/                 llama.cpp 引擎與 Qwen4 權重（不進 git）
└── data/                   個人詞庫與私人錄音（不進 git）
```

## 開發與測試

自動測試不需要 GPU 或模型：轉錄與摘要都用替身。

```bash
uv pip install --python .venv/Scripts/python.exe -r requirements-dev.txt
node --test --test-timeout=30000 tests/*.test.mjs   # Node 測試
.venv/Scripts/python.exe -m pytest -rs                # Python 測試（缺 FFmpeg 會略過 1 項）

npm install && npx playwright install firefox         # 第一次跑瀏覽器測試前
npm run test:browser                                  # 瀏覽器測試
```

瀏覽器測試只用 Firefox：全新的 Chromium 設定檔在 Windows 上會探測系統密碼，可能累積登入失敗而鎖住帳號。

真實模型的轉錄與摘要品質靠手動驗證與評估工具，見 [docs/runbook.md](docs/runbook.md#驗證與實驗) 與[實驗索引](docs/experiments/README.md)。還沒做完的事列在 [docs/plans/BACKLOG.md](docs/plans/BACKLOG.md)。

## 已知限制

- 每 180 秒硬切音訊，可能切斷詞；重疊語音與短插話容易分錯講者。
- 講者只以編號區分，不辨認姓名。
- 轉錄品質只在公開樣本上量過，還沒有自家會議的人工標註真值。
- 目前只在 Windows + RTX 5090 驗證過；`--nano` 模式未驗證。

## 文件

- [docs/README.md](docs/README.md)：所有文件的入口，每份寫「什麼時候讀」
- [docs/architecture.md](docs/architecture.md)：架構與資料流
- [docs/runbook.md](docs/runbook.md)：安裝、維護、其他模型服務、測試指令
- [docs/experiments/README.md](docs/experiments/README.md)：實驗結果索引

## 授權

程式碼以 [Apache License 2.0](LICENSE) 授權。使用的模型不在本 repo 內，各有自己的授權條款（Cohere Transcribe 2、pyannote Community-1、Qwen4），請依各模型頁面的條款使用。
