# 架構

VoxDigest 是單機的會議整理工具：瀏覽器上傳一份錄音，本機轉成帶時間與講者的繁中逐字稿，再交給本機大型語言模型整理成決議、待辦、未決與重點，每項都指回逐字稿段落。全程只連 127.0.0.1。

## 行程與連接埠

| 行程 | 入口 | 連接埠 |
|---|---|---|
| 網頁服務 | `server.mjs` 的 `app()`，由 `start-qwen.mjs` 或 `start.mjs` 啟動 | 8765 |
| 預設摘要引擎 | `start-qwen.mjs` 啟動 `models/llama.cpp-b12977/llama-server.exe` 載入 Qwen4 KLX-IQ1_S | 18458 |
| 外部摘要服務（選用） | `start.mjs [port]`，例如 Strata | 預設 18457（`core.mjs` 的 `defaultPort`） |
| 轉錄 | 每次上傳由 `audio.mjs` 啟動 `.venv` 的 `transcribe.py --gui`，處理完即結束 | 無 |

## 資料流

1. **上傳**：瀏覽器（`index.html`、`ui.js`、`workspace.css`）把音檔 POST 到 `/transcribe`。`audio.mjs` 把串流寫進系統暫存目錄（上限 2 GiB），啟動 `transcribe.py`，把它印出的階段（decode、transcribe、block i n、speakers）轉成 NDJSON 回傳進度。結束後一律刪暫存檔。
2. **轉錄**（`transcribe.py`）：FFmpeg 轉 16 kHz 單聲道 → Cohere 2 每 180 秒一塊辨識 → CTC 對齊取字詞時間（缺字時暫借繁體字形對齊，再還原原字）→ pyannote Community-1 分講者 → 每段取時間交集最大的講者。無法唯一定位的字放在相鄰錨點之間、標「未辨識」。`raw` 保留模型原字，`rows` 是整塊轉臺灣繁體（OpenCC s2tw）後再按原位置取字。`terminology.py` 依 `glossary.json` 產生術語核對建議（只建議、不改字）。
3. **摘要**：瀏覽器 POST `/summary`。`meeting.mjs` 把逐字稿按每批約 3,200 bytes 的 JSON 切批，逐批交給 `core.mjs` 的 `bridge()` 呼叫 `/v1/chat/completions`，再把各批筆記合併，直到剩一批；合併不下去時保留分段筆記（`sectional`）。來源編號一路換算回原始段落。Qwen 入口另外：引用編號錯誤時以 JSON schema 限制重試一次，輸出經 OpenCC 轉繁體。
4. **個人詞庫**：`/dictionary` 讀寫 `data/personal-glossary.json`，以 revision 比對防止分頁互蓋，寫入用暫存檔改名。比對邏輯 `terms.mjs` 由瀏覽器與伺服器共用。
5. **評估工具**：`bench.mjs`（合成會議摘要，紀錄寫到 `runs/`）、`asr-score.mjs` + `score.mjs`（CER 與講者中點命中）。

## 規則與擋住它的測試

| 規則 | 因為 | 由哪裡擋 |
|---|---|---|
| 只接受同主機、同來源的請求，其餘 403 | 逐字稿與錄音不能被其他網頁讀走或送出 | `tests/summary-server.test.mjs`、`tests/personal-dictionary.test.mjs`、`tests/audio-upload.test.mjs` |
| 同時只處理一份工作（409）；使用者斷線就取消上游請求 | 單張 GPU，避免排隊與殘留運算 | `tests/summary-server.test.mjs`、`tests/audio-upload.test.mjs` |
| 摘要每項的來源必須是 1..n 的段落編號，回應模型名稱須一致、不可截斷 | 摘要要能點回原文核對，不能靜默換模型 | `tests/summary-server.test.mjs`、`tests/summary-retry.test.mjs` |
| 長稿分批時來源編號換算回原始段落；單段過長直接報錯 | 合併後的引用仍要指向原文 | `tests/meeting-batching.test.mjs` |
| 無法定位的字標「未辨識」，不硬派給相鄰講者；`raw` 保留原字 | 寧可讓使用者回聽，也不要編出錯的講者 | `tests/test_transcribe.py`（SpeakerAlignment、TranscriptionBlocks） |
| 術語建議只產生候選，需使用者勾選才改字 | 自動替換會悄悄改掉正確內容 | `tests/test_transcribe.py`（TermReview）、`tests/terms.test.mjs` |
| 詞庫同時儲存只成功一個；損壞的檔案不覆寫 | 不讓分頁互蓋或把使用者的詞庫清空 | `tests/personal-dictionary.test.mjs` |
| 上傳暫存檔在成功、失敗、取消時都刪除 | 錄音是私人資料 | `tests/audio-upload.test.mjs` |

沒有自動測試的部分：瀏覽器介面（`ui.js`）、`start-qwen.mjs` 啟動流程、真實模型的轉錄與摘要品質。這些靠手動驗證，見 [runbook.md](runbook.md) 與 [BACKLOG](plans/BACKLOG.md)。
