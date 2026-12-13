---
name: verify
description: How to verify a VoxDigest change before commit - which test step to run for which files, what passing looks like, and the manual GPU checks (launcher smoke, real transcription). Use before committing, after editing any source, test, launcher or glossary file, or when asked to run / check the app.
---

# Verify VoxDigest

The step list is [.claude/verify.json](../../verify.json); this file explains each step. Run from the repo root.

| Changed | Run | Pass looks like | Time |
|---|---|---|---|
| `server.mjs`, `core.mjs`, `meeting.mjs`, `audio.mjs`, `terms.mjs`, `score.mjs`, `tests/*.test.mjs` | `node --test tests/*.test.mjs` | `# tests 61`, `# fail 0` | ~2 s |
| `transcribe.py`, `terminology.py`, `glossary.json`, `tests/test_transcribe.py`, `pytest.ini`, `requirements*.txt` | `.venv/Scripts/python.exe -m pytest` | `18 passed` | ~4 s |
| `start-qwen.mjs`, `start-qwen.bat`, UI files, or anything the summary path touches | launcher smoke (manual, below) | see below | ~1 min |
| `transcribe.py`, `audio.mjs` behaviour on real audio | real transcription (manual, below) | see below | ~2 min |

The two automatic steps are independent; run them in parallel. Pass the Node test files as a glob, not the `tests/` directory (the local delete guard refuses a directory argument).

## Manual: launcher smoke (ask the user first)

Loads the 19 GB Qwen4 model onto the RTX 5090 and holds ports 8765 and 18458.

1. Confirm nothing listens on 8765 / 18458.
2. Start `node start-qwen.mjs` in the background; wait for `VoxDigest http://127.0.0.1:8765` (model load is usually under a minute, the launcher waits up to 10).
3. `GET http://127.0.0.1:8765/models` with header `Host: 127.0.0.1:8765` lists `Qwen4-35B-A3B-KLX-IQ1_S`.
4. `POST /summary` with headers `origin: http://127.0.0.1:8765`, `content-type: application/json` and body `{"rows": <GET /sample>, "model": "Qwen4-35B-A3B-KLX-IQ1_S"}` returns 200 with `items`, each with `sources` in 1..5, text in Traditional Chinese.
5. Stop the launcher; confirm both ports stop accepting connections.

## Manual: real transcription (ask the user first)

Uses a private recording; never send it or its transcript anywhere.

`.venv/Scripts/python.exe -X utf8 -B transcribe.py data/gui-check/20261127-holdout.mp3 <scratchpad>/holdout.json` with `HF_HUB_OFFLINE=1`. Output must be a new file. Pass: JSON with non-empty `rows` and `raw`; speakers are `SPEAKER_xx` or `未辨識`.
