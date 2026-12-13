# VoxDigest

繁中夾英文的會後整理原型。Phase 0 使用 Node.js 22+ 內建 HTTP 和原生 HTML，無 npm 套件。ASR 為獨立的 Python CLI。沒有資料庫、即時錄音或雲端 API。

## 在這台 Windows 電腦開始

1. 將會議錄音放到自己建立的 data 目錄。在專案目錄執行下列命令，將檔名改成實際檔名。模型已快取，輸出檔必須是新檔。
2. 雙擊 `start-qwen.bat`，等到視窗出現 [本機核對頁](http://127.0.0.1:8765) 網址。此入口會啟動已驗證的本機 KLX-IQ1_S 和網頁。完成後在該視窗按 Ctrl+C 停止兩者。
3. 匯入 meeting.json，選取原錄音，再按「連線模型」。核對 Qwen4-35B-A3B-KLX-IQ1_S 後按「整理重點」，點來源聽原音，最後下載紀錄。也可先匯入 runs/mixed-verified.json，搭配 runs/mixed.wav 試用。

```powershell
$env:HF_HUB_OFFLINE = '1'
rtk proxy .venv\Scripts\python.exe -B transcribe.py data/meeting.m4a data/meeting.json
```

此入口使用 runs/b12977/llama-server.exe 與 runs/qwen-packs/KLX-IQ1_S/Qwen4-35B-A3B-KLX-IQ1_S.gguf，推論埠為 18458。這兩個本機資產不隨原始碼散布。摘要文字和期限會在本機經 .venv 中的 OpenCC 轉為繁體，講者識別與引用編號保持不變。版本、下載來源及限制見 [實測紀錄](docs/plan.md)。若使用已啟動的其他服務，請改用下方原有入口。

## 本機核對頁

雙擊 start.bat 或在專案目錄執行下列命令，瀏覽 http://127.0.0.1:8765 。最後的 18457 為推論服務埠，可替換。

```powershell
rtk proxy node start.mjs 18457
```

先用內建合成逐字稿。也可匯入 TXT（每行一段）或轉錄產出的 JSON，選取原錄音，點時間跳轉。選取錄音只用於播放。TXT 沒有時間戳。匯入含 raw 的 JSON 後，可展開「核對辨識原文」。下載的 JSON 保留段落、原文（若有）與摘要。重新匯入讀取段落與原文，不還原舊摘要。關閉頁面前請下載結果，沒有自動存檔。

啟動已載入模型的本機服務，在頁面選「連線模型」，核對名稱後才按「整理重點」。使用無需驗證的本機 /v1/models 與 /v1/chat/completions。服務必須傳回相同 model 和 stop。只連 127.0.0.1，禁止重新導向。請確認該服務本身不轉送雲端或保存敏感紀錄。

推論服務只會收到文字、段落編號與講者，長稿另送分段筆記。網頁服務按每批約 3,200 UTF-8 bytes 的 JSON 分段，逐批整理後再合併，來源編號指回原始逐字稿。單段太長、回應被截斷或筆記無法縮短時會停止，請拆段重試。建議至少 8,192 tokens 上下文，確認服務未靜默截斷。合併可能遺漏更正或引入誤判，請點來源逐項核對，尤其是負責人、期限與否定語句。

[Strata](https://github.com/Niko1221/Strata) 可先用已安裝的 pack 驗證協定。[Basalt](https://github.com/jesdga95/basalt) 使用相容的 .basalt pack。已用 Strata 0.1.69 的 inkling-2-mini-sq-20 在 18457 實測摘要。Basalt 未驗證。比較 GGUF 量化請使用同版支援 Qwen4 的 llama.cpp 與相同上下文、模板、推理設定。模型別名不證明載入的檔案，請另記雜湊。不要把不同引擎和封裝的差異歸因於量化。

## 轉錄

使用隔離的 Python 3.11 或 3.12 環境、支援 RTX 5090 的 CUDA PyTorch 和相符的 torchaudio，並確認 FFmpeg 可執行。先在 [Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) 確認存取權，透過 HF 本機登入或環境提供授權。首次載入會下載模型，快取完成後可設 HF_HUB_OFFLINE=1。不要把 token 放入專案。以下假設已啟用專案隔離環境。

```powershell
rtk proxy python -m pip install -r requirements.txt
rtk proxy python -c "import torch; print(torch.cuda.is_available(), torch.cuda.get_arch_list())"
rtk proxy python transcribe.py data/meeting.m4a data/meeting.json
```

需自行提供 data/ 下錄音。輸出不可覆寫。先跑短音訊，失敗保留原檔。可加 --nano。依 [Cohere 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0) 中文模式，先轉錄後做全檔講者分離。每 180 秒硬切有斷詞風險。取時間交集最大的單一講者，不含多人重疊標記或真名辨識。

已用 RTX 5090 跑過 Cohere 2 與 Community-1，nano 尚未驗證。raw 完整保留模型輸出的字形，rows 用 OpenCC s2tw 轉為臺灣繁體。若出現 `Timed text differs from raw`，請展開原文核對。無時間對齊或重複字位置不明的內容標為「未辨識」，顯示的是相鄰已知位置之間的核對範圍，可能為零秒。模型明確回報 unaligned_words 或順序無法匹配時仍拒絕輸出。短插話與重疊語音容易分錯講者。

## 驗證與實驗

```powershell
rtk proxy node test.mjs
rtk proxy .venv\Scripts\python.exe -B -m unittest -v test_transcribe
rtk proxy node bench.mjs 18457
rtk proxy node bench.mjs 18457 "MODEL_ID" "engine-version pack-hash GPU context settings"
rtk proxy node asr-score.mjs data/ref.json data/meeting.json data/map.json
```

test.mjs 使用本機臨時 HTTP 模型替身，不量測 AI 品質。bench 第一條列出模型，第二條替換為精確 ID 與執行環境後使用合成案例，輸出至 runs/。評分契約在 docs/experiments/。若服務不回報 token usage 則無該項，GPU 峰值須另量測。bench 保留原評測提示詞；核對頁另有提案及未指派工作判斷規則。

ASR 參考與預測格式為 [{"start":0,"end":2,"speaker":"Amy","text":"測試 FP16"}]，單位為秒，或放在 rows 欄位。map.json 由人工指定，例如 {"SPEAKER_00":"Amy"}。短片段 CER 採 NFKC、小寫、去空白與標點，繁簡視為不同字。講者分數檢查非重疊參考段中點，漏報算錯，不能代替 DER。

預測為空陣列時，評分器將所有參考字計為刪除，CER 為 1。參考段中點若同時落在多個參考段則排除，沒有可評分中點時 midpointAccuracy 為 null。若同一中點命中多個預測段則算錯。空白參考仍會拒絕。

Python 測試會在專案目錄暫建 181 秒雙聲道靜音 WAV，以實際 FFmpeg 轉為 16 kHz 單聲道，再用模擬辨識結果檢查跨 180 秒的時間偏移與講者切換。找不到 FFmpeg 時會略過這項測試。此測試無法判斷真實語音的辨識品質或切片斷詞。

## 本機狀態

本機使用 cmd.exe 跑 rtk。PowerShell 的 WindowsApps 啟動路徑曾回報 CreateProcessAsUserW failed: 5。專案無 .git。已在 .venv 安裝 CUDA 依賴並完成 Community-1 授權下載。以下為本機安裝與啟動離線摘要服務的命令，服務需在另一個 cmd.exe 視窗維持執行。

```bat
rtk proxy uv --cache-dir runs\uv-cache --no-progress pip install --python .venv\Scripts\python.exe -r requirements.txt --torch-backend=auto
rtk proxy cmd.exe /d /c %LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd serve --config %LOCALAPPDATA%\Strata\launch\sq-20-64k.json --host 127.0.0.1 --port 18457 --offline
```

Strata 的 8080 啟動設定不代表實際監聽埠。重啟後可用 rtk proxy node bench.mjs 18457 查驗模型。更換埠時用 rtk proxy node start.mjs PORT。更新前先用下列命令檢查，保留正在執行的模型。這次使用者目錄 update.lock 無法寫入，指定工作區後也無法連 GitHub。未變更權限、未安裝更新。

```bat
rtk proxy cmd.exe /d /c "%LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd" update --check --json
rtk proxy cmd.exe /d /c "%LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd" update --check --components-dir "%CD%\runs\strata-check" --json
```
