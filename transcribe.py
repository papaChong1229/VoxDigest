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


def decode(audio, device, model_id, progress=None):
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
    return decode_blocks(audio, device, processor, model, progress,
                         vocab=processor.alignment_tokenizer.get_vocab())


def alignment_texts(texts, vocab, convert):
    """Use an equivalent CTC glyph only where the decoded character has no label."""
    mapped = []
    for text in texts:
        traditional = convert(text)
        if len(traditional) != len(text):
            return texts
        mapped.append("".join(
            b if a not in vocab and b in vocab and "\u4e00" <= a <= "\u9fff" else a
            for a, b in zip(text, traditional)
        ))
    return mapped


def original_chunks(chunks, mapped, texts):
    """Restore decoder spelling before matching timestamps to the raw transcript."""
    source = "".join("".join(texts).split())
    target = "".join("".join(mapped).split())
    if len(source) != len(target):
        raise ValueError("Alignment alias changed offsets")
    # If aliasing collapses two spellings, never choose one by position alone.
    limit = len(target)
    latest = []
    for chunk in reversed(chunks):
        token = "".join(chunk["text"].split())
        if not token:
            continue
        limit = target.rindex(token, 0, limit)
        latest.append(source[limit:limit + len(token)])
    cursor = 0
    restored = []
    for chunk in chunks:
        token = "".join(chunk["text"].split())
        if not token:
            continue
        pos = target.index(token, cursor)
        cursor = pos + len(token)
        if source[pos:cursor] != latest.pop():
            raise ValueError("Ambiguous alignment alias")
        restored.append({**chunk, "text": source[pos:cursor]})
    return restored


def align_texts(processor, texts, logits, batch, mapped):
    def align(inputs):
        return processor.align_word_timestamps(
            inputs, logits, batch["attention_mask"],
            language="zh", audio_chunk_index=batch["audio_chunk_index"]
        )[0]

    if mapped != texts:
        try:
            result = align(mapped)
            if not result.get("unaligned_words"):
                chunks = original_chunks(result["chunks"], mapped, texts)
                return {**result, "chunks": chunks}
        except ValueError:
            pass
    return align(texts)


def decode_blocks(audio, device, processor, model, progress=None, *, vocab=None):
    from opencc import OpenCC

    converter = OpenCC("s2tw") if vocab else None
    words, raw = [], []
    # Bound generation memory even on multi-hour recordings.
    block = 16000 * 180
    for pos in range(0, len(audio), block):
        if progress:
            progress(f"block {pos // block + 1} {(len(audio) + block - 1) // block}")
        batch = processor.apply_transcription_request(
            audio[pos:pos + block], language="zh"
        ).to(device, dtype=model.dtype)
        output = model.generate(**batch, return_alignment_logits=True)
        texts = processor.decode(output.sequences, skip_special_tokens=True)
        mapped = alignment_texts(texts, vocab, converter.convert) if converter else texts
        aligned = align_texts(processor, texts, output.alignment_logits, batch, mapped)
        raw.append({"offset": pos / 16000, "transcripts": texts})
        if aligned.get("unaligned_words"):
            raise ValueError("Unaligned words detected, refusing incomplete transcript")
        # Tokens without CTC labels can disappear even with no unaligned_words.
        original = "".join(texts)
        timed = "".join(word["text"] for word in aligned["chunks"])
        if [c for c in original if c.isalnum()] != [c for c in timed if c.isalnum()]:
            warnings.warn(
                f"Timed text differs from raw at block {pos / 16000:g}s. "
                "Review restored spans against raw.", RuntimeWarning
            )
        for word in aligned["chunks"]:
            start, end = word["timestamp"]
            words.append((pos / 16000 + start, pos / 16000 + end, word["text"]))
    return words, raw


def group(words, turns, *, merge=True):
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
        if (not merge or not rows or name != rows[-1]["speaker"] or start - rows[-1]["end"] > 1.2
                or start - rows[-1]["start"] >= 25):
            rows.append(dict(start=start, end=end, speaker=name, text=text.strip()))
        else:
            row = rows[-1]
            left, right = row["text"][-1], text.strip()[0]
            space = all(c.isascii() and c.isalnum() for c in (left, right))
            row["text"] += (" " if space else "") + text.strip()
            row["end"] = max(end, row["end"])
    return rows


def restore_rows(rows, source, start, end, *, display=None):
    """Use only chunk anchors that occupy the same span in both directions."""
    offsets = [i for i, char in enumerate(source) if not char.isspace()]
    compact = "".join(source[i] for i in offsets)
    if display is None:
        display = source
    if len(display) != len(source):
        raise ValueError("Converted text does not match transcript offsets")
    tokens = ["".join(row["text"].split()) for row in rows]
    latest = []
    limit = len(compact)
    for token in reversed(tokens):
        limit = compact.rfind(token, 0, limit)
        if limit < 0:
            raise ValueError("Timed text cannot be matched to raw transcript")
        latest.append(limit)

    restored = []
    cursor = 0

    def gap(text, left, right):
        text = text.strip()
        if not text:
            return
        # Closing punctuation belongs to the preceding utterance. Never give
        # a speaker credit for unsupported words between two timed rows.
        if restored:
            while text and text[0] in "，。！？、；：,.!?;:」』）":
                restored[-1]["text"] += text[0]
                text = text[1:].lstrip()
        if text:
            restored.append(dict(start=left, end=max(left, right), speaker="未辨識", text=text))

    position = 0
    for row, token, last in zip(rows, tokens, reversed(latest)):
        match = compact.index(token, position)
        position = match + len(token)
        if match != last:
            continue
        first = offsets[match]
        after = offsets[position - 1] + 1
        previous = restored[-1] if restored else None
        between = display[cursor:first]
        if (previous and previous["speaker"] == row["speaker"]
                and row["start"] - previous["end"] <= 1.2
                and row["start"] - previous["start"] < 25
                and not any(c.isalnum() for c in between)):
            previous["text"] += display[cursor:after]
            previous["end"] = max(previous["end"], row["end"])
        else:
            left = previous["end"] if previous else start
            gap(between, min(left, row["start"]), row["start"])
            restored.append({**row, "text": display[first:after]})
        cursor = after
    gap(display[cursor:], restored[-1]["end"] if restored else start, end)
    return restored


def transcript_rows(words, turns, raw, duration):
    from opencc import OpenCC

    converter = OpenCC("s2tw")
    rows = []
    index = 0
    for i, block in enumerate(raw):
        start = block["offset"]
        end = raw[i + 1]["offset"] if i + 1 < len(raw) else duration
        first = index
        while index < len(words) and words[index][0] < end:
            index += 1
        timed = group(words[first:index], turns, merge=False)
        source = "".join(block["transcripts"])
        # Phrase disambiguation needs context even across uncertain CTC spans.
        display = converter.convert(source)
        restored = restore_rows(timed, source, start, end, display=display)
        rows.extend(restored)
    if index != len(words):
        raise ValueError("Timestamp outside recording")
    return rows


def read_pcm(path, *, uploaded=False):
    formats = ["-format_whitelist", "wav,mp3,mov,flac,ogg,aac,matroska,webm,asf,aiff,mp4,m4a,3gp,3g2,mj2"] if uploaded else []
    return subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
        *formats, "-i", str(path.resolve()), "-vn", "-ac", "1", "-ar", "16000",
        "-f", "f32le", "pipe:1"
    ])


def add_review(result):
    try:
        from terminology import review_terms
        result["review"] = review_terms(result["rows"])
    except (ImportError, OSError, ValueError) as exc:
        warnings.warn(f"Term review unavailable: {exc}", RuntimeWarning)
        result["reviewUnavailable"] = True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--nano", action="store_true")
    parser.add_argument("--gui", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if not args.input.is_file() or args.output.exists():
        parser.error("Input must exist and output must be new")

    def stage(name):
        if args.gui:
            print(name, flush=True)

    started = time.monotonic()
    stage("decode")
    pcm = read_pcm(args.input, uploaded=args.gui)
    if not pcm:
        raise ValueError("No audio stream")
    stage("transcribe")
    import numpy as np
    import torch
    from pyannote.audio import Pipeline

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model_id = "CohereLabs/cohere-transcribe-2.0" + ("-nano" if args.nano else "")
    audio = np.frombuffer(pcm, dtype="<f4").copy()
    del pcm
    with torch.inference_mode():
        words, raw = decode(audio, device, model_id, stage)
    gc.collect()
    if device == "cuda":
        torch.cuda.empty_cache()
    stage("speakers")
    diarizer = Pipeline.from_pretrained("pyannote/speaker-diarization-community-1")
    diarizer.to(torch.device(device))
    output = diarizer({"waveform": torch.from_numpy(audio)[None, :], "sample_rate": 16000})
    turns = [(s.start, s.end, speaker) for s, speaker in output.exclusive_speaker_diarization]
    rows = transcript_rows(words, sorted(turns), raw, len(audio) / 16000)
    if not rows:
        raise ValueError("No speech detected")
    result = dict(rows=rows, raw=raw, model=model_id, device=device,
                  seconds=time.monotonic()-started, duration=len(audio)/16000,
                  peak_allocated=torch.cuda.max_memory_allocated() if device=="cuda" else None)
    if args.gui:
        add_review(result)
    payload = json.dumps(result, ensure_ascii=False, indent=2)
    with args.output.open("x", encoding="utf-8") as file:
        file.write(payload)


if __name__ == "__main__":
    main()
