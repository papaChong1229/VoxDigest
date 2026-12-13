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

此時的待辦為對齊漏字、繁簡差異、Community-1 與量化比較。後續結果見下方。

## 目標執行與驗收

1. 保留 raw 和已對齊時間，依原文順序重建段落再轉臺灣繁體。跨段無法確定歸屬的字單列未辨識。用缺字、英文、標點與跨講者測試及同一份 CV 音檔檢查。
2. 用 Community-1 離線執行完整 CLI，對有參考的多人樣本計分。另測中英夾雜、重疊與長音檔。記錄失敗與 GPU 使用。
3. 保持只連 localhost，核對 HTML 匯入、來源跳轉、保存原文與長稿處理。按實驗契約核對 GGUF 來源、設定、摘要與失敗。
4. 以獨立審查、回歸及實機證據逐項核對。原始碼修改前副本在 runs/before-goal，無 Git。保留原始錄音，還原時只取本輪修改且確認未有後續編輯的檔案。

## 2026-12-13 完整 ASR 驗證

Community-1 已完成授權與下載。以下皆以 HF_HUB_OFFLINE=1、同一 RTX 5090、Cohere 2 完整版、pyannote.audio 4.2.0、OpenCC 1.4.2 s2tw 執行，未以參考文字引導辨識。先前僅警告的版本與單做 ASR 的測試仍留在 runs/。最終版本以雙向比對尋找可唯一定位的 chunk，未定位字保留在相鄰錨點間，歸為「未辨識」。先以整塊原文轉換繁體，再按原始位置取字。三組輸出與各自 raw 整塊轉換後的文字去空白比對一致，且 raw 與前次完全相同。

| 測試 | 秒數 | 嚴格 CER | 講者中點命中 | PyTorch 峰值配置 bytes |
| --- | ---: | ---: | ---: | ---: |
| Common Voice 25 zh-TW | 46.428 | 5/83，6.02% | 3/10 | 4561168896 |
| TaiMECS 真人朗讀 | 59.928 | 4/338，1.18% | 5/6 | 4621556736 |
| AISHELL-4 會議 | 297.744 | 11.56% | 24/37 | 5104598528 |

- Common Voice 來源見前段。十位不同朗讀者只分出三群，依首次出現順序做一對一人工對照。這是短語音壓力測試，不代表一般會議的講者數。
- [JacobLinCool / TaiMECS](https://huggingface.co/datasets/JacobLinCool/TaiMECS)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，83f397e41840ba187cc6833e1320bd2e5fa858f1），只取前六筆 human，轉 16 kHz 單聲道、每段後加一秒靜音。為同一人台灣華語夾英文，測中英文辨識，不能以此判斷多人分離能力。
- [AISHELL-4](https://huggingface.co/datasets/shenyunhang/AISHELL-4)（Apache-2.0，df062e4993eeb9873605f8c74d6fac1db0560799），取 test 的 L_R003S01C02 前 29 個片段，核對 TextGrid 長度後串接第 1 聲道。六位講者，41 個有文字的參考段，排除 4 個重疊中點。移除標記後將人工參考轉為繁體，依起點排序。三個主要講者按長發言內容核對，其餘短插話未強行對應。原始碼中的 CER 會受重疊順序、口頭語、分詞與標註符號影響。此為國語實錄，與 TaiMECS 中英朗讀分開驗證。
- 講者分數計入漏報與未辨識，沒有用人工答案重切預測。保守處理後實錄有 46/115 列為未辨識，含單字。中點命中比初版少 3，換取不把無法定位的字強派給相鄰講者。GPU 數字為同一 Python 行程依序處理的累積峰值，非獨占整卡使用量。

本機驗證程式 runs/verify_asr.py 以相同 CLI 入口依序處理三份音訊，輸出檔需為新檔。以下可直接重新評分，不需再次轉錄。

```bat
rtk proxy node asr-score.mjs runs/ref.json runs/cv-verified.json runs/cv-map.json
rtk proxy node asr-score.mjs runs/mixed-ref.json runs/mixed-verified.json runs/mixed-map.json
rtk proxy node asr-score.mjs runs/meeting-ref.json runs/meeting-verified.json runs/meeting-map.json
rtk proxy node asr-score.mjs runs/dialogue-ref.json runs/dialogue-verified.json runs/dialogue-map.json
```

另以 [CAiRE / ASCEND](https://huggingface.co/datasets/CAiRE/ASCEND)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，737e9800ae31be9932ba8464c80366559bd28424）做雙人中英混合壓力測試。runs/dialogue.py 依 test session 1 檔名的起始時間拼混 42 筆錄音，從 793.479 秒起，重採樣及振幅正規化，參考文字轉臺灣繁體。此衍生樣本沿用 CC BY-SA 4.0。17 段同時含漢字和拉丁字母。這是重建混音，兩條軌道未經額外同步校正，不能等同原始現場收音。兩人被切成五群，依開頭發言對照 01→17、04→3，其他群未映射。CER 25.92%，中點 13/25，排除 17 個重疊中點。未解決重疊逐字分離。

## 本機摘要與量化驗收

原本全域 llama.cpp b10437 不識別 qwen4exp。改在 runs/b12977 使用 [v1.1.1 對應 b12977](https://github.com/ggml-org/llama.cpp/releases/tag/b12977) Windows CUDA 13.5 x64，依發行頁 SHA-256 驗證。模型取自 [KarLexAI](https://huggingface.co/KarLexAI/Qwen4-35B-A3B-GGUF/tree/d92d79d5bcbe5028d3f296d3abb23cb4aaa572dd) 與 [Unsloth](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/tree/3260a77d6f04ad2a5b227b1915b6a1d148140fad)。XL 對應 Unsloth 的 UD-Q5_K_XL 與 UD-Q4_K_XL。

| Qwen4-35B-A3B | 事實及來源 | 盲評 | 回應 ms | 合計 tokens | 裝置峰值 MiB | 檔案 GB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| UD-Q5_K_XL | 4/4 | C 3/3 | 3448 | 480 | 29045 | 43.20 |
| UD-Q4_K_XL | 4/4 | D 3/3 | 3699 | 486 | 25719 | 36.24 |
| KLX-IQ1_S | 4/4 | A 3/3 | 5744 | 484 | 16720 | 19.29 |
| UD-Q4_K_M | 4/4 | B 3/3 | 1566 | 481 | 25774 | 35.18 |

使用相同 Jinja 模板、8192 context、seed 42、關閉 reasoning、單 slot、temperature 0、max_tokens 4096。每組一次，來源與執行證據在 runs/ 各量化名稱的 -benchmark.json 及其 record 指向的檔案，包含 SHA-256。最初的監測程式遇到 spawn EPERM，尚未送推論請求，換到可啟動 nvidia-smi 的環境後才正式計分。顯存為推論中每 200 ms 抽樣的整卡用量。自動卸載層數、封裝、檔案快取和同時下載造成的負載會變動，單次回應時間不含載入，不能據此推論量化造成速度差異。

後續依 2026-12-13-followup.yaml 另測三題。亂序資料在 runs/anonymous.json，對照表在 runs/order.json 及各 -key.json。四組都保留更正期限和未決方案，沒有替 Leo 指派工作，只有 A 另外明述 Leo 沒有承接。四組盲評都使用繁中，按事前規則保留最小的 KLX-IQ1_S。初篩 KLX 曾出現簡體字，仍需核對。三組非保留權重和下載壓縮檔已清除。保留的是這台機器的實驗選項，不代表其他會議或引擎的品質保證。

## 核對頁與最終回歸

量化測試完成後，核對頁另採 meetingInstruction。bench.mjs 仍走原本的 system prompt，原比較的 sample 與 instruction SHA-256 為 4d278334c94a487ae56d604a8866c88c8e4e63da33bb3e88efea174a439a4fbb。下列開發案例經過提示詞調整，不能當作新的盲評。

- runs/UD-Q4_K_M-meeting.json 保留早期把「我有個想法」誤列待辦的結果。runs/live-final-sample.json 和 runs/live-final-correction.json 記錄中間版本漏填責任人或期限。原始檔都保留在本機。
- 雙擊 start-qwen.bat 後實際由 8765 呼叫本機 18458，OpenCC 只處理輸出文字與期限。runs/live-release-sample.json 四項正確，包含 Amy、下禮拜五、資料整理未指派。runs/live-release-meeting.json 將登記牌提案標為未決，回指原稿第 89–115 段。runs/live-release-correction.json 將 Nora 的期限改為本週五，引用第 1、22 段。摘要只提及第 15–20 項背景檢查，不可視為逐項完整的會議紀錄。
- Firefox 實測匯入 mixed-verified.json、核對 raw、選錄音、按鍵前無 POST、連線及摘要、由來源點回逐字稿與播放、下載後比對 rows 和 raw、再匯入 TXT 清除舊結果。1280 與 390 px 無水平溢出，截圖在 output/playwright/。Ctrl+C 後確認 8765、18458 不再接受連線。
- Node 測試覆蓋中途斷線取消上游 HTTP 並釋放忙碌狀態、長稿來源還原與合併停止條件。中途取消是否讓各家推論引擎立即停止 GPU 運算，仍視引擎而定。12 項 Python 測試涵蓋實際 FFmpeg、跨塊、雙向錨點及轉換語境。獨立審查指出的重複字歸屬與取消請求問題已修正並複審。
