# VoxDigest 安裝、維護與驗證

[回到專案首頁](../README.md) · [文件入口](README.md) · [實驗索引](experiments/README.md)

以下供重建環境、排查問題或更換模型時使用。命令從專案根目錄執行，沿用本機的 rtk。已配置好的電腦直接執行 [start-qwen.bat](../start-qwen.bat)。

## 啟動前檢查

| 項目 | 用途與位置 |
|---|---|
| Node.js 22 以上 | 啟動網頁和本機服務，無需 npm 安裝步驟 |
| FFmpeg | 解碼錄音，須能從啟動視窗執行 |
| `.venv/Scripts/python.exe`、`.venv/Scripts/opencc.exe` | 轉錄、講者分離、術語比對與繁中轉換 |
| Hugging Face 本機快取 | Cohere 2 與 Community-1。GUI 使用離線模式，換電腦或帳號後須重新確認快取 |
| `models/llama.cpp-b12977/llama-server.exe` 與同目錄執行檔依賴 | 本機摘要引擎 |
| `models/qwen4-KLX-IQ1_S/Qwen4-35B-A3B-KLX-IQ1_S.gguf` | 本機 Qwen4 權重 |

請保留 `models` 中的引擎與權重，它們不在 git 裡，只複製原始碼無法重建整套服務。要重新下載時，llama.cpp b12977 Windows CUDA 版整個資料夾（含所有 DLL）放到 `models/llama.cpp-b12977/`，權重放到 `models/qwen4-KLX-IQ1_S/`；`runs/` 裡當年的下載腳本仍寫舊位置 `runs/b12977`、`runs/qwen-packs/`，下載後要搬過來。模型版本與來源見[本機摘要與量化驗收](experiments/2026-12-13-codex-log.md#本機摘要與量化驗收)。`runs` 是實驗紀錄與證據，內容說明見 [runs/README.md](../runs/README.md)。

`start-qwen.bat` 會切換到專案目錄，以 `--open` 執行 `app/start-qwen.mjs`。程式先在 127.0.0.1:18458 載入模型，確認模型名稱後才在 127.0.0.1:8765 提供工作區。載入最多等待 10 分鐘。若顯示埠已占用，先檢查是否已開啟工作區，勿重複啟動。摘要文字與期限經 OpenCC 轉繁體，講者與引用編號保持不變。

## 轉錄環境與命令列測試

專案環境是 uv 建立的 `.venv`（Python 3.12），需要支援 RTX 5090 的 CUDA PyTorch 和相符的 torchaudio，並確認 FFmpeg 可執行。先在 [Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) 確認存取權，透過 HF 本機登入或環境提供授權。首次載入會下載模型，快取完成後可設 HF_HUB_OFFLINE=1。不要把 token 放入專案。以下命令在 Git Bash 從專案根目錄執行；`requirements.txt` 是執行所需，`requirements-dev.txt` 另加 pytest。

```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -r requirements-dev.txt --torch-backend=auto
.venv/Scripts/python.exe -c "import torch; print(torch.cuda.is_available(), torch.cuda.get_arch_list())"
.venv/Scripts/python.exe -X utf8 -B app/transcribe.py data/meeting.m4a data/meeting.json
```

需自行提供 data/ 下錄音。輸出不可覆寫。先跑短音訊，失敗保留原檔。可加 --nano。依 [Cohere 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0) 中文模式，先轉錄後做全檔講者分離。每 180 秒硬切有斷詞風險。取時間交集最大的單一講者，不含多人重疊標記或真名辨識。

已用 RTX 5090 跑過 Cohere 2 與 Community-1，nano 尚未驗證。raw 完整保留模型輸出的字形，rows 用 OpenCC s2tw 轉為臺灣繁體。若出現 `Timed text differs from raw`，請展開原文核對。無時間對齊或重複字位置不明的內容標為「未辨識」，顯示的是相鄰已知位置之間的核對範圍，可能為零秒。模型明確回報 unaligned_words 或順序無法匹配時仍拒絕輸出。短插話與重疊語音容易分錯講者。

套件下載快取用 uv 預設的使用者快取（原本放在 `runs/uv-cache`，2026-12-13 起不再放專案內）。

## 時間對齊與內建詞庫

新轉錄在 CTC 時間對齊時，若缺少原字且詞表有對應繁體字，會暫用該字尋找時間，再還原模型原字並依實際講者區間分配。若對應位置有歧義或無法對齊，會退回原字流程。這項調整不會重新分配已儲存的 JSON，需從音檔重新轉錄才會套用。測試數字見[辨識品質實驗](experiments/2026-12-13-codex-log.md#辨識品質實驗)。

內建詞庫在 [app/glossary.json](../app/glossary.json)。每項填入標準用詞 term、可選的常見誤聽 aliases 和一組附近應出現的 context 提示詞。中文比對使用 pypinyin 忽略聲調，三字以上可有一處平翹舌差異。提示詞從前後各 48 字取得，最多延伸到同講者、間隔一秒以內的相鄰段落。只處理段落內完整的詞，跨段斷詞可能漏掉。內建詞庫修改會在下次轉錄生效，勾選不會自動寫回詞庫。

OpenCC s2tw 用來保留臺灣繁體字形。s2twp 額外的地域用語轉換限於詞庫內的核對建議，避免把「三視圖」改成「三檢視」。測試紀錄見[術語校正實驗](experiments/2026-12-13-codex-log.md#術語校正實驗)。

## 改用其他本機摘要服務

先停止預設入口，兩種啟動方式共用工作區埠。下列入口只啟動網頁，另需已載入模型的服務。

雙擊 start.bat 或在專案目錄執行下列命令，瀏覽 http://127.0.0.1:8765 。最後的 18457 為推論服務埠，可替換。

```powershell
rtk proxy node app/start.mjs 18457
```

頁面自動連線，如有多個模型請在右上角選擇。使用無需驗證的本機 /v1/models 與 /v1/chat/completions。服務必須傳回相同 model 和 stop。只連 127.0.0.1，禁止重新導向。請確認該服務本身不轉送雲端或保存敏感紀錄。

推論服務只會收到文字、段落編號與講者，長稿另送分段筆記。網頁服務按每批約 3,200 UTF-8 bytes 的 JSON 分段，逐批整理後再合併，來源編號指回原始逐字稿。Qwen 入口遇到格式或引用編號錯誤會限制輸出格式並重試該批一次。筆記無法再縮短時，畫面會提示按段整理，請另核對跨段的更正。單段太長或回應被截斷時會停止，請拆段重試。建議至少 8,192 tokens 上下文。有效編號不保證內容正確，請點來源逐項核對，尤其是負責人、期限與否定語句。

[Strata](https://github.com/Niko1221/Strata) 可先用已安裝的 pack 驗證協定。[Basalt](https://github.com/jesdga95/basalt) 使用相容的 .basalt pack。已用 Strata 0.1.69 的 inkling-2-mini-sq-20 在 18457 實測摘要。Basalt 未驗證。比較 GGUF 量化請使用同版支援 Qwen4 的 llama.cpp 與相同上下文、模板、推理設定。模型別名不證明載入的檔案，請另記雜湊。不要把不同引擎和封裝的差異歸因於量化。

### 這台電腦的 Strata 範例

在另一個 cmd.exe 視窗執行並保持開啟。

```bat
rtk proxy cmd.exe /d /c %LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd serve --config %LOCALAPPDATA%\Strata\launch\sq-20-64k.json --host 127.0.0.1 --port 18457 --offline
```

Strata 的 8080 啟動設定不代表實際監聽埠。使用 `rtk proxy node tools/bench.mjs 18457` 確認模型。以下命令只檢查更新，先前在本機遇過 update.lock 寫入及 GitHub 連線問題。

```bat
rtk proxy cmd.exe /d /c "%LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd" update --check --json
rtk proxy cmd.exe /d /c "%LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd" update --check --components-dir "%CD%\runs\strata-check" --json
```

## 驗證與實驗

程式回歸測試，不需要 GPU 或模型，兩條可同時跑。改到哪些檔要跑哪條見 [.claude/verify.json](../.claude/verify.json)。

```powershell
rtk proxy node --test --test-timeout=30000 tests/*.test.mjs
rtk proxy .venv\Scripts\python.exe -m pytest -rs
```

瀏覽器測試：第一次先 `npm install` 與 `npx playwright install firefox`，之後 `npm run test:browser`。它用 Playwright 的 Firefox 實際操作網頁，轉錄與模型用替身；只用 Firefox，因為全新的 Chromium 設定檔會探測 Windows 密碼而可能鎖帳號。

Node 測試（`tests/*.test.mjs`，Node 內建測試框架）用本機臨時 HTTP 模型替身，不量測 AI 品質。Python 測試（`tests/test_transcribe.py`，pytest）用模擬的辨識結果檢查對齊與講者分配。pytest 裝在 `requirements-dev.txt`。

下列是選用的模型評估，需要正在運行的推論服務或自備參考資料。範例使用 Strata 的 18457，預設 Qwen4 入口請改用 18458。

```powershell
rtk proxy node tools/bench.mjs 18457
rtk proxy node tools/bench.mjs 18457 "MODEL_ID" "engine-version pack-hash GPU context settings"
rtk proxy node tools/asr-score.mjs data/ref.json data/meeting.json data/map.json
```

bench 第一條列出模型，第二條替換為精確 ID 與執行環境後使用合成案例，輸出至 runs/。評分契約在 docs/experiments/。若服務不回報 token usage 則無該項，GPU 峰值須另量測。bench 保留原評測提示詞；核對頁另有提案及未指派工作判斷規則。

ASR 參考與預測格式為 [{"start":0,"end":2,"speaker":"Amy","text":"測試 FP16"}]，單位為秒，或放在 rows 欄位。map.json 由人工指定，例如 {"SPEAKER_00":"Amy"}。短片段 CER 採 NFKC、小寫、去空白與標點，繁簡視為不同字。講者分數檢查非重疊參考段中點，漏報算錯，不能代替 DER。

預測為空陣列時，評分器將所有參考字計為刪除，CER 為 1。參考段中點若同時落在多個參考段則排除，沒有可評分中點時 midpointAccuracy 為 null。若同一中點命中多個預測段則算錯。空白參考仍會拒絕。

Python 測試會在系統暫存目錄建 181 秒雙聲道靜音 WAV（檔名含空白與中文，用來檢查路徑處理），以實際 FFmpeg 轉為 16 kHz 單聲道，再用模擬辨識結果檢查跨 180 秒的時間偏移與講者切換。找不到 FFmpeg 時會略過這項測試。此測試無法判斷真實語音的辨識品質或切片斷詞。
