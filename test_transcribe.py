from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import Mock
import wave

from transcribe import alignment_texts, decode_blocks, group, read_pcm, restore_rows, transcript_rows


class TermReview(unittest.TestCase):
    def candidates(self, text):
        from terminology import review_terms
        groups = review_terms([dict(text=text, start=0, end=1, speaker="A")])
        return [edit for group in groups for edit in group["edits"]]

    def test_context_required_and_canonical_text_preserved(self):
        self.assertEqual(self.candidates("他的個子高，電影前段很長。"), [])
        self.assertEqual(self.candidates("模型使用 VRAM，物件需要三視圖。"), [])
        self.assertEqual(self.candidates("模型的 XVRAN 和 VRAN2"), [])
        self.assertEqual(self.candidates("請先保護敏感個子")[0]["after"], "個資")

    def test_repeated_aliases_and_utf16_positions(self):
        edits = self.candidates("𠀀物件三四圖與三四圖，安裝軟件")
        self.assertEqual([e["at"] for e in edits], [4, 8, 14])
        self.assertEqual([e["reason"] for e in edits], ["近音", "近音", "臺灣用詞"])

    def test_context_does_not_cross_speaker_or_long_pause(self):
        from terminology import review_terms
        left = dict(text="模型量化", start=0, end=1, speaker="A")
        right = dict(text="VRAN", start=1, end=2, speaker="A")
        self.assertEqual(review_terms([left, right])[0]["row"], 1)
        self.assertEqual(review_terms([left, dict(right, speaker="B")]), [])
        self.assertEqual(review_terms([left, dict(right, start=3, end=4)]), [])

    def test_invalid_vocabulary_does_not_lose_transcript(self):
        from transcribe import add_review
        from unittest.mock import patch
        result = {"rows": [{"text": "保留"}]}
        with patch("terminology.Path.read_text", return_value='[{"term":"測試","aliases":[""]}]'):
            with self.assertWarns(RuntimeWarning):
                add_review(result)
        self.assertTrue(result["reviewUnavailable"])
        self.assertEqual(result["rows"], [{"text": "保留"}])


class TranscriptionBlocks(unittest.TestCase):
    def setUp(self):
        self.processor = Mock()
        self.processor.apply_transcription_request.return_value.to.return_value = {
            "attention_mask": [1], "audio_chunk_index": [0]
        }
        self.model = Mock()

    def test_ctc_alias_preserves_original_and_uses_only_missing_labels(self):
        self.processor.decode.return_value = ["测试 GPU。"]
        self.processor.align_word_timestamps.return_value = [{"chunks": [
            {"text": "測", "timestamp": (0, .2)}, {"text": "试", "timestamp": (.2, .4)},
            {"text": "GPU", "timestamp": (.4, 1)}]}]
        words, raw = decode_blocks([0], "cpu", self.processor, self.model,
                                   vocab={"測", "试", "試"})
        self.assertEqual(self.processor.align_word_timestamps.call_args.args[0], ["測试 GPU。"])
        self.assertEqual(raw[0]["transcripts"], ["测试 GPU。"])
        self.assertEqual(words, [(0, .2, "测"), (.2, .4, "试"), (.4, 1, "GPU")])
        self.assertEqual(transcript_rows(words, [(0, 1, "A")], raw, 1),
                         [dict(start=0, end=1, speaker="A", text="測試 GPU。")])
        self.assertEqual(alignment_texts(["标架"], {"標"}, lambda _: "標"), ["标架"])

    def test_ambiguous_or_failed_alias_reverts_to_original_alignment(self):
        for bad in ({"chunks": [{"text": "測", "timestamp": (0, .2)}]},
                    {"unaligned_words": ["測"]}, ValueError("bad alias")):
            self.processor.decode.return_value = ["测測"]
            self.processor.align_word_timestamps.side_effect = [
                [bad] if isinstance(bad, dict) else bad,
                [{"chunks": [{"text": "測", "timestamp": (.5, .8)}]}]]
            with self.assertWarns(RuntimeWarning):
                words, raw = decode_blocks([0], "cpu", self.processor, self.model, vocab={"測"})
            self.assertEqual(self.processor.align_word_timestamps.call_args.args[0], ["测測"])
            self.assertEqual(words, [(.5, .8, "測")])
            self.assertEqual(raw[0]["transcripts"], ["测測"])

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg required for audio conversion")
    def test_audio_to_speaker_rows_across_boundary(self):
        with tempfile.NamedTemporaryFile(dir=".", suffix=" 合成.wav", delete=False) as source:
            path = Path(source.name)
        try:
            with wave.open(str(path), "wb") as wav:
                wav.setparams((2, 2, 8000, 0, "NONE", ""))
                wav.writeframes(bytes(181 * 8000 * 2 * 2))
            audio = memoryview(read_pcm(path)).cast("f")
            self.assertEqual(read_pcm(path, uploaded=True), audio.tobytes())
        finally:
            path.unlink()
        self.assertEqual(len(audio), 181 * 16000)
        self.processor.decode.side_effect = [["測試"], ["FP16"]]
        self.processor.align_word_timestamps.side_effect = [
            [{"chunks": [{"timestamp": (179, 180), "text": "測試"}]}],
            [{"chunks": [{"timestamp": (0, 1), "text": "FP16"}]}],
        ]
        progress = []
        words, raw = decode_blocks(audio, "cpu", self.processor, self.model, progress.append)
        self.assertEqual(progress, ["block 1 2", "block 2 2"])
        requests = self.processor.apply_transcription_request.call_args_list
        self.assertEqual([len(c.args[0]) for c in requests], [180 * 16000, 16000])
        self.assertEqual(raw, [{"offset": 0, "transcripts": ["測試"]},
                               {"offset": 180, "transcripts": ["FP16"]}])
        self.assertEqual(group(words, [(179, 180, "A"), (180, 181, "B")]), [
            dict(start=179, end=180, speaker="A", text="測試"),
            dict(start=180, end=181, speaker="B", text="FP16"),
        ])

    def test_unaligned_words_reject_partial_transcript(self):
        self.processor.align_word_timestamps.return_value = [{"unaligned_words": ["FP16"]}]
        with self.assertRaisesRegex(ValueError, "Unaligned words"):
            decode_blocks([0.0], "cpu", self.processor, self.model)

    def test_missing_ctc_character_warns_and_retains_raw(self):
        self.processor.decode.return_value = ["上课。"]
        self.processor.align_word_timestamps.return_value = [{
            "chunks": [{"timestamp": (0, 0.5), "text": "上"}], "unaligned_words": []
        }]
        with self.assertWarnsRegex(RuntimeWarning, "differs from raw at block 0s"):
            words, raw = decode_blocks([0.0], "cpu", self.processor, self.model)
        self.assertEqual(raw[0]["transcripts"], ["上课。"])
        self.assertEqual(words, [(0, 0.5, "上")])


class SpeakerAlignment(unittest.TestCase):
    def test_restore_inside_row_preserves_english_and_raw(self):
        words = [(0, 1, "结"), (1, 2, "测试"), (2, 3, "FP"), (3, 4, "16")]
        raw = [{"offset": 0, "transcripts": ["结构测试 FP16。"]}]
        rows = transcript_rows(words, [(0, 4, "A")], raw, 4)
        self.assertEqual("".join(r["text"] for r in rows), "結構測試 FP16。")
        self.assertEqual(rows[1],dict(start=1,end=1,speaker="未辨識",text="構"))
        self.assertEqual(raw[0]["transcripts"], ["结构测试 FP16。"])

    def test_ambiguous_repeated_anchor_is_not_assigned(self):
        words = [(1, 1.5, "A"), (1.5, 2, "B")]
        rows = transcript_rows(words, [(0, 2, "S")], [{"offset": 0, "transcripts": ["AAB"]}], 2)
        self.assertEqual(rows, [dict(start=0, end=1.5, speaker="未辨識", text="AA"),
                                dict(start=1.5, end=2, speaker="S", text="B")])

    def test_conversion_keeps_context_across_missing_tokens(self):
        raw = [{"offset": 0, "transcripts": ["清干净"]}]
        rows = transcript_rows([(0, 1, "清干")], [(0, 2, "A")], raw, 2)
        self.assertEqual([r["text"] for r in rows], ["清乾", "淨"])
        self.assertEqual(rows[1]["speaker"], "未辨識")

    def test_missing_boundary_has_no_invented_speaker(self):
        rows = group([(1, 2, "上"), (4, 5, "好")], [(1, 2, "A"), (4, 5, "B")])
        restored = restore_rows(rows, "來上課。好！", 0, 6)
        self.assertEqual([r["speaker"] for r in restored], ["未辨識", "A", "未辨識", "B"])
        self.assertEqual(restored[2], dict(start=2, end=4, speaker="未辨識", text="課。"))
        self.assertEqual("".join(r["text"] for r in restored), "來上課。好！")

    def test_missing_whole_block_and_repeated_words(self):
        raw = [{"offset": 0, "transcripts": ["浏览"]},
               {"offset": 180, "transcripts": ["好好。"]}]
        rows = transcript_rows([(181, 182, "好好")], [(181, 182, "B")], raw, 183)
        self.assertEqual(rows, [dict(start=0, end=180, speaker="未辨識", text="瀏覽"),
                                dict(start=181, end=182, speaker="B", text="好好。")])

    def test_inconsistent_alignment_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "cannot be matched"):
            restore_rows(group([(0, 1, "XY")], []), "YX", 0, 1)

    def test_maximum_overlap_and_gap(self):
        rows = group([(0, 0.8, "台灣"), (0.8, 2, "GPU"), (2, 3, "測試")],
                     [(0, 1, "A"), (1, 2, "B")])
        self.assertEqual([r["speaker"] for r in rows], ["A", "B", "未辨識"])
        self.assertEqual(rows[1]["start"], 0.8)
        self.assertEqual(rows[1]["end"], 2)

    def test_bilingual_spacing_and_pause(self):
        rows = group([(0, 1, "測試"), (1, 2, "ONNX"), (2, 3, "Runtime"),
                      (5, 6, "完成")], [(0, 6, "A")])
        self.assertEqual([r["text"] for r in rows], ["測試ONNX Runtime", "完成"])

    def test_empty(self):
        self.assertEqual(group([], []), [])


if __name__ == "__main__":
    unittest.main()
