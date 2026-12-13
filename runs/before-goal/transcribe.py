"""Offline, sequential GPU transcription of local meeting recordings."""
import argparse
import gc
import json
import os
from pathlib import Path
import subprocess
import time
import warnings

os.environ["PYANNOTE_METRICS_ENABLED"] = "0"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"


def decode(audio, device, model_id):
    import torch
    from huggingface_hub import snapshot_download
    from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

    # On Windows, offline Hub subfolder lookup can silently use the main
    # tokenizer for the CTC head. Load both components from one local snapshot.
    snapshot = snapshot_download(
        model_id, allow_patterns=["*.json", "*.safetensors", "*.txt", "*.model", "*.jinja"]
    )
    processor = AutoProcessor.from_pretrained(snapshot)
    model = AutoModelForSpeechSeq2Seq.from_pretrained(
        snapshot, dtype=torch.bfloat16 if device == "cuda" else torch.float32
    ).to(device).eval()
    return decode_blocks(audio, device, processor, model)


def decode_blocks(audio, device, processor, model):
    words, raw = [], []
    # Bound generation memory even on multi-hour recordings.
    block = 16000 * 180
    for pos in range(0, len(audio), block):
        batch = processor.apply_transcription_request(
            audio[pos:pos + block], language="zh"
        ).to(device, dtype=model.dtype)
        output = model.generate(**batch, return_alignment_logits=True)
        texts = processor.decode(output.sequences, skip_special_tokens=True)
        aligned = processor.align_word_timestamps(
            texts, output.alignment_logits, batch["attention_mask"],
            language="zh", audio_chunk_index=batch["audio_chunk_index"]
        )[0]
        raw.append({"offset": pos / 16000, "transcripts": texts})
        if aligned.get("unaligned_words"):
            raise ValueError("Unaligned words detected, refusing incomplete transcript")
        # Tokens without CTC labels can disappear even with no unaligned_words.
        original = "".join(texts)
        timed = "".join(word["text"] for word in aligned["chunks"])
        if [c for c in original if c.isalnum()] != [c for c in timed if c.isalnum()]:
            warnings.warn(
                f"Timed text differs from raw at block {pos / 16000:g}s. "
                "Check raw before using the transcript.", RuntimeWarning
            )
        for word in aligned["chunks"]:
            start, end = word["timestamp"]
            words.append((pos / 16000 + start, pos / 16000 + end, word["text"]))
    return words, raw


def group(words, turns):
    rows = []
    first = 0
    for start, end, text in words:
        if not text.strip():
            continue
        while first < len(turns) and turns[first][1] <= start:
            first += 1
        best, name = 0, "未辨識"
        for i in range(first, len(turns)):
            a, b, label = turns[i]
            if a >= end:
                break
            overlap = min(b, end) - max(a, start)
            if overlap > best:
                best, name = overlap, label
        if (not rows or name != rows[-1]["speaker"] or start - rows[-1]["end"] > 1.2
                or start - rows[-1]["start"] >= 25):
            rows.append(dict(start=start, end=end, speaker=name, text=text.strip()))
        else:
            row = rows[-1]
            left, right = row["text"][-1], text.strip()[0]
            space = all(c.isascii() and c.isalnum() for c in (left, right))
            row["text"] += (" " if space else "") + text.strip()
            row["end"] = max(end, row["end"])
    return rows


def read_pcm(path):
    return subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
        "-i", str(path.resolve()), "-vn", "-ac", "1", "-ar", "16000",
        "-f", "f32le", "pipe:1"
    ])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--nano", action="store_true")
    args = parser.parse_args()
    if not args.input.is_file() or args.output.exists():
        parser.error("Input must exist and output must be new")

    import numpy as np
    import torch
    from pyannote.audio import Pipeline

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model_id = "CohereLabs/cohere-transcribe-2.0" + ("-nano" if args.nano else "")
    started = time.monotonic()
    pcm = read_pcm(args.input)
    audio = np.frombuffer(pcm, dtype="<f4").copy()
    del pcm
    with torch.inference_mode():
        words, raw = decode(audio, device, model_id)
    gc.collect()
    if device == "cuda":
        torch.cuda.empty_cache()
    diarizer = Pipeline.from_pretrained("pyannote/speaker-diarization-community-1")
    diarizer.to(torch.device(device))
    output = diarizer({"waveform": torch.from_numpy(audio)[None, :], "sample_rate": 16000})
    turns = [(s.start, s.end, speaker) for s, speaker in output.exclusive_speaker_diarization]
    rows = group(words, sorted(turns))
    if not rows:
        raise ValueError("No speech detected")
    result = dict(rows=rows, raw=raw, model=model_id, device=device,
                  seconds=time.monotonic()-started, duration=len(audio)/16000,
                  peak_allocated=torch.cuda.max_memory_allocated() if device=="cuda" else None)
    payload = json.dumps(result, ensure_ascii=False, indent=2)
    with args.output.open("x", encoding="utf-8") as file:
        file.write(payload)


if __name__ == "__main__":
    main()
