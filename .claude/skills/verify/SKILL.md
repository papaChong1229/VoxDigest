---
name: verify
description: How to verify a VoxDigest change before commit - which test step to run for which files, what passing looks like, and the manual GPU checks (launcher smoke with real upload and summary, real transcription). Use before committing, after editing any source, test, launcher or glossary file, or when asked to run / check the app.
---

# Verify VoxDigest

The step list is [.claude/verify.json](../../verify.json); this file explains each step. Run from the repo root in Git Bash.

| Changed | Run | Pass looks like | Time |
|---|---|---|---|
| `app/server.mjs`, `app/core.mjs`, `app/meeting.mjs`, `app/audio.mjs`, `app/terms.mjs`, `tools/score.mjs`, `app/index.html`, `app/workspace.css`, `tests/*.mjs` | `node --test --test-timeout=30000 tests/*.test.mjs` | `# fail 0`, `# skipped 0` (exact count in verify.json) | ~2 s |
| `app/transcribe.py`, `app/terminology.py`, `app/glossary.json`, `tests/test_transcribe.py`, `pytest.ini`, `requirements*.txt` | `ffmpeg -version >/dev/null && .venv/Scripts/python.exe -m pytest -rs` | `18 passed`, nothing skipped | ~4 s |
| `app/ui.js`, `app/index.html`, `app/workspace.css`, or any server module the page calls | `npm run test:browser` (Playwright Firefox, fakes for transcriber and model) | `# fail 0`, `# todo 0` | ~15 s |
| `app/start-qwen.mjs`, `start-qwen.bat`, `app/audio.mjs`, or the real summary path | launcher smoke (manual, below) | see below | ~3 min |
| `app/transcribe.py`, `app/terminology.py` on real audio | transcription CLI (manual, below) | see below | ~2 min |

The automatic steps are independent; run them in parallel. The browser step needs `npm install` and `npx playwright install firefox` once; keep it on Firefox (fresh Chromium profiles probe the Windows password and can lock the account). Pass the Node test files as a glob, not the `tests/` directory (the local delete guard refuses a directory argument). `start.mjs`, `bench.mjs` and `asr-score.mjs` have no automated test yet (BACKLOG B-11).

## Manual: launcher smoke (ask the user first)

Loads the 19 GB Qwen4 model and the ASR models onto the RTX 5090, holds ports 8765 and 18458, and reads a private recording. Never send the recording or its transcript anywhere.

1. Confirm nothing listens on 8765 / 18458 (`wtm ports`).
2. Start `node app/start-qwen.mjs` from the repo root; wait for `VoxDigest http://127.0.0.1:8765` (the launcher waits up to 10 minutes for the model).
3. `curl -s http://127.0.0.1:8765/models` lists `Qwen4-35B-A3B-KLX-IQ1_S`.
4. Upload through the real path: `curl -s -X POST http://127.0.0.1:8765/transcribe -H "origin: http://127.0.0.1:8765" -H "content-type: application/octet-stream" --data-binary @data/gui-check/20261127-holdout.mp3` streams `{"stage":...}` lines and ends with one `{"doc":{"rows":[...]}}` line with non-empty rows.
5. Summary: POST `/summary` with the same `origin` header, `content-type: application/json` and body `{"rows": <GET /sample>, "model": "Qwen4-35B-A3B-KLX-IQ1_S"}` returns `items`, each with `sources` in 1..5 and Traditional Chinese text.
6. Stop the launcher; confirm both ports stop accepting connections.

## Manual: transcription CLI (ask the user first)

`HF_HUB_OFFLINE=1 .venv/Scripts/python.exe -X utf8 -B app/transcribe.py data/gui-check/20261127-holdout.mp3 "$TEMP/voxdigest-holdout-$(date +%s).json"`. The output path must be new. Pass: exit 0, JSON with non-empty `rows` and `raw`; speakers are `SPEAKER_xx` or `未辨識`.
