# VoxDigest Phase 0
Tier 3。起點為空目錄，無 Git，僅新增專案內檔案。未授權發布。
目標：繁中夾英文，會後檔案處理。即時音訊延後。
1. ASR 使用 Cohere 2 與 pyannote，保留時間、講者和原文。以標註片段測 CER 和講者歸屬。
2. 以 localhost OpenAI 協定串接已啟動的服務，確認回報模型。先用合成逐字稿驗證決議、否定、責任及來源，再比較量化。保留失敗案例。
3. 本機 HTML 支援匯入與核對來源，離線測試與實機結果分開。禁止自動向外傳送逐字稿。
驗證見 README。模型相容性、長文字、重疊語音、GPU 峰值待實機測試。失敗保留輸入，停止服務可回復。未驗證的量化不設成預設。

## 2026-12-13 接續紀錄

離線驗證已涵蓋 FFmpeg 重採樣、模擬跨片時間戳與講者切換、未對齊文字拒收、漏報及重疊中點計分。Node 測試與 Python 5 項測試通過。實機仍缺 ASR 依賴與標註錄音。此次 uv 連 PyPI 回報 10061，離線快取缺符合版本的 transformers。本機 18457 與 8080 查詢模型皆回報 ECONNREFUSED。

## 2026-12-13 實機驗證

- 已在 .venv 安裝 113 個套件，uv pip check 通過。RTX 5090 實跑 torch 2.14.1+cu130、torchaudio 2.11.0+cu130、transformers 5.27.1。pyannote.audio 4.2.0 可匯入，Community-1 的 config.yaml 回傳 403。
- [Common Voice 25 zh-TW](https://huggingface.co/datasets/OpenFormosa/common_voice_25_zh-TW) CC0 test 第 0–9 筆，版本 64c9032216e7844283fa95ca10ceca06665fd6f3。十位朗讀者依序拼接共 46.428 秒，以朗讀提示文字為參考，非自然會議。Cohere 2 e317dfd3fbb332e2478a9d8f6672a5a73731ce6b 在 Windows 離線依 ID 載入時誤用主 tokenizer，造成 CTC 越界。改讀同一本機 snapshot 後離線成功。十段時間皆落在各自錄音範圍內。
- raw 和 rows 對繁中參考的 CER 都是 31/83，未做繁簡轉換。但去標點後 raw 有 83 字，rows 僅 75 字。CTC 對齊遺漏「构、则、课、浏、览、扬、顿、课」，已加警告及回歸測試。未推算缺字的時間或講者。下列重跑命令使用本機 runs/ 留存的檔案，輸出須是新路徑。未跑講者分離，空 map 所得講者數值無效。

```bat
rtk proxy .venv\Scripts\python.exe -X utf8 -B runs\asr_check.py runs\cv.wav runs\repeat.json
rtk proxy node asr-score.mjs runs/ref.json runs/repeat.json runs/map.json
```

- 依 README 啟動 Strata 0.2.22 build 0.1.69、Inkling SQ20、65536 context、offline，實測 18457。合成案例四項均有正確來源，依次為 [1]、[2,4,5]、[3]、[5]。耗時 4824 ms，紀錄 runs/4e73170a-da94-46fe-8817-f23d7534a094.json。只驗證摘要流程，未做量化比較。

下一步先解決對齊漏字與繁簡差異，再以有授權的 Community-1 和中英夾雜的多人會議檢驗講者歸屬。量化比較仍依原實驗契約執行。
