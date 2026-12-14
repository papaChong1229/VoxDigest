"""Review-only term candidates. All offsets refer to the original displayed row."""
import json
from pathlib import Path
import re

from opencc import OpenCC
from pypinyin import lazy_pinyin


def sound_match(left, right):
    if left == right:
        return "同音"
    differences = [(a, b) for a, b in zip(left, right) if a != b]
    if len(right) >= 3 and len(differences) == 1:
        a, b = differences[0]
        if re.sub(r"^([zcs])h", r"\1", a) == re.sub(r"^([zcs])h", r"\1", b):
            return "近音"
    return None


def review_terms(rows, *, context=True, glossary=None):
    if glossary is None:
        glossary = json.loads(Path(__file__).with_name("glossary.json").read_text(encoding="utf8"))
    if not isinstance(glossary, list):
        raise ValueError("Glossary must be a list")
    regional = OpenCC("s2twp")
    rules = []
    for entry in glossary:
        if not isinstance(entry, dict) or not isinstance(entry.get("term"), str) or not entry["term"].strip():
            raise ValueError("Missing term")
        for values in (entry.get("aliases", []), entry.get("context")):
            if not isinstance(values, list) or any(not isinstance(s, str) or not s.strip() for s in values):
                raise ValueError("Expected lists of nonempty aliases and context cues")
        if not entry["context"]:
            raise ValueError("Missing context cues")
        term = entry["term"]
        sounds = lazy_pinyin(term) if re.fullmatch(r"[一-龥]+", term) else []
        aliases = []
        for alias in entry.get("aliases", []):
            left = r"(?<![A-Za-z0-9])" if alias[0].isascii() else ""
            right = r"(?![A-Za-z0-9])" if alias[-1].isascii() else ""
            aliases.append(re.compile(left + re.escape(alias) + right, re.I | re.ASCII))
        rules.append((term, sounds, aliases, entry["context"]))
    review = []
    for i, row in enumerate(rows):
        text = row["text"]
        # A single pass over each Chinese run keeps polyphone context intact.
        runs = [(m.start(), lazy_pinyin(m.group())) for m in re.finditer(r"[一-龥]+", text)]
        hits = []
        for term, sounds, aliases, cues in rules:
            matches = [(m.start(), m.group(), "詞庫") for pattern in aliases for m in pattern.finditer(text)]
            if sounds:
                for base, syllables in runs:
                    for j in range(len(syllables) - len(sounds) + 1):
                        match = sound_match(syllables[j:j+len(sounds)], sounds)
                        if match:
                            pos = base+j
                            token = text[pos:pos+len(sounds)]
                            if token != term:
                                matches.append((pos, token, match))
            for pos, token, kind in matches:
                if token == term:
                    continue
                end = pos+len(token)
                before, after = text[:pos], text[end:]
                for neighbor in (i-1, i+1):
                    if not 0 <= neighbor < len(rows) or row["speaker"] in ("未辨識", "未標記"):
                        continue
                    other = rows[neighbor]
                    if other["speaker"] != row["speaker"]:
                        continue
                    if neighbor < i and row["start"]-other["end"] <= 1:
                        before = other["text"]+before
                    if neighbor > i and other["start"]-row["end"] <= 1:
                        after += other["text"]
                sides = (before[-48:].lower(), after[:48].lower())
                found = [cue for cue in cues if any(cue.lower() in side for side in sides)]
                # Longer matching n-grams contribute more evidence for competing terms.
                score = sum(min(3, len(cue)) for cue in found)
                if context and score < 2:
                    continue
                if regional.convert(token) == term:
                    kind = "臺灣用詞"
                hits.append((pos, end, token, term, kind, found, score))
        edits = []
        limit = 0
        for pos, end, token, term, kind, found, score in sorted(hits, key=lambda h: (h[0], -h[1], -h[6])):
            if pos < limit:
                continue
            limit = end
            # Browser string offsets use UTF-16 code units.
            edits.append(dict(at=len(text[:pos].encode("utf-16-le"))//2, before=token,
                              after=term, reason=kind, cues=found))
        if edits:
            review.append(dict(row=i, source=text, edits=edits))
    return review
