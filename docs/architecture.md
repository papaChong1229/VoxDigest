# 架構

程式本體在 `app/`，評估工具在 `tools/`；下文的檔名都在這兩個資料夾內。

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
2. **轉錄**（`transcribe.py`）：FFmpeg 轉 16 kHz 單聲道 → Cohere 2 每 180 秒一塊辨識 → CTC 對齊取字詞時間（缺字時暫借繁體字形對齊，再還原原字）→ pyannote Community-1 分講者 → 每個已對齊的詞塊取時間交集最大的講者，交集為零的標「未辨識」。沒有時間、無法唯一定位的字放在相鄰錨點之間，也標「未辨識」。模型明確回報 `unaligned_words` 或文字順序無法配對時整份拒絕輸出。`raw` 保留模型原字，`rows` 是整塊轉臺灣繁體（OpenCC s2tw）後再按原位置取字。`terminology.py` 依 `glossary.json` 產生術語核對建議（只建議、不改字）。
3. **摘要**：瀏覽器 POST `/summary`。`meeting.mjs` 把逐字稿按每批約 3,200 bytes 的 JSON 切批，逐批交給 `core.mjs` 的 `bridge()` 呼叫 `/v1/chat/completions`，再把各批筆記合併，直到剩一批。合併後的批數沒有變少時：網頁服務（一律帶 `keepSections`）回傳分段筆記並標 `sectional`，其他呼叫端報錯。來源編號一路換算回原始段落。模型名稱不符、回應被截斷（`finish_reason` 不是 stop）、HTTP 失敗都直接報錯。Qwen 入口（`retryInvalid`）在回應格式有誤時（JSON 解析、欄位、來源編號）以 JSON schema 限制重試該批一次，輸出的 text 與 due 經 OpenCC 轉繁體。
4. **個人詞庫**：`/dictionary` 讀寫 `data/personal-glossary.json`，以 revision 比對防止分頁互蓋，寫入用暫存檔改名。比對邏輯 `terms.mjs` 由瀏覽器與伺服器共用。
5. **評估工具**：`bench.mjs`（合成會議摘要，紀錄寫到 `runs/`）、`asr-score.mjs` + `score.mjs`（CER 與講者中點命中）。

## 規則與擋住它的測試

| 規則 | 因為 | 測試實際驗到的 |
|---|---|---|
| 帶外部 `Origin` 的請求一律 403；只聽 127.0.0.1；頁面不連外 | 逐字稿與錄音不能被其他網頁讀走或送出 | 三個 HTTP 測試檔驗外部 Origin 被拒；`tests/browser/ui.test.mjs` 驗頁面所有請求都到本機、沒有被 CSP 擋下的外連嘗試。錯誤 Host 沒有測試 |
| 同時只處理一份音檔（第二份 409）；使用者斷線就取消上游請求 | 單張 GPU，避免排隊與殘留運算 | `tests/audio-upload.test.mjs` 驗上傳 409 與取消；`tests/summary-server.test.mjs` 驗摘要 409（第二份不送到模型，含內容還在傳時另一份已開始的情況；收內容前那道檢查只是捷徑，拿掉不算錯）與取消後上游連線關閉、服務仍可用 |
| 摘要每項的來源必須是 1..n 的段落編號；回應模型名稱須一致、不可截斷 | 摘要要能點回原文核對，不能靜默換模型 | `tests/summary-server.test.mjs`、`tests/summary-retry.test.mjs` |
| 長稿分批時來源編號換算回原始段落；單段過長直接報錯 | 合併後的引用仍要指向原文 | `tests/meeting-batching.test.mjs` |
| 無法定位的字標「未辨識」，不硬派給相鄰講者；`raw` 保留原字 | 寧可讓使用者回聽，也不要編出錯的講者 | `tests/test_transcribe.py`（SpeakerAlignment、TranscriptionBlocks） |
| 術語建議只產生候選，已採用的校正保留 | 自動替換會悄悄改掉正確內容 | `tests/test_transcribe.py`（TermReview）、`tests/terms.test.mjs`、`tests/browser/ui.test.mjs`（勾選後套用並更新逐字稿） |
| 詞庫同時儲存只成功一個；過期 revision 409；損壞的檔案不覆寫 | 不讓分頁互蓋或把使用者的詞庫清空 | `tests/personal-dictionary.test.mjs` |
| 上傳暫存檔處理完要刪除 | 錄音是私人資料 | `tests/audio-upload.test.mjs` 驗成功、取消、轉錄失敗三條 |

瀏覽器介面由 `tests/browser/ui.test.mjs` 在 Firefox 裡實際操作：上傳、自動摘要、來源跳轉、下載與再匯入、TXT、摘要失敗、個人詞庫、窄螢幕版面、只連本機。沒有自動測試的部分：`start-qwen.mjs` 啟動流程、真實模型的轉錄與摘要品質。這些靠手動驗證，見 [runbook.md](runbook.md) 與 [BACKLOG](plans/BACKLOG.md)。
