from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import Mock
import wave

from transcribe import decode_blocks, group, read_pcm


class TranscriptionBlocks(unittest.TestCase):
    def setUp(self):
        self.processor = Mock()
        self.processor.apply_transcription_request.return_value.to.return_value = {
            "attention_mask": [1], "audio_chunk_index": [0]
        }
        self.model = Mock()

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg required for audio conversion")
    def test_audio_to_speaker_rows_across_boundary(self):
        with tempfile.NamedTemporaryFile(dir=".", suffix=" 合成.wav", delete=False) as source:
            path = Path(source.name)
        try:
            with wave.open(str(path), "wb") as wav:
                wav.setparams((2, 2, 8000, 0, "NONE", ""))
                wav.writeframes(bytes(181 * 8000 * 2 * 2))
            audio = memoryview(read_pcm(path)).cast("f")
        finally:
            path.unlink()
        self.assertEqual(len(audio), 181 * 16000)
        self.processor.decode.side_effect = [["測試"], ["FP16"]]
        self.processor.align_word_timestamps.side_effect = [
            [{"chunks": [{"timestamp": (179, 180), "text": "測試"}]}],
            [{"chunks": [{"timestamp": (0, 1), "text": "FP16"}]}],
        ]
        words, raw = decode_blocks(audio, "cpu", self.processor, self.model)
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
