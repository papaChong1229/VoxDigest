import os,sys,json
from pathlib import Path
os.environ["HF_HUB_OFFLINE"]="1"
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"]="1"
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import transcribe
from opencc import OpenCC
cc=OpenCC("s2tw")
for clip in ("cv","mixed","meeting"):
    file=Path(f"runs/{clip}-verified.json")
    sys.argv=["transcribe.py",f"runs/{clip}.wav",str(file)]
    transcribe.main()
    doc=json.loads(file.read_bytes())
    assert doc["raw"]==json.loads(Path(f"runs/{clip}-checked.json").read_bytes())["raw"]
    source="".join(cc.convert("".join(block["transcripts"])) for block in doc["raw"])
    result="".join(r["text"] for r in doc["rows"])
    assert "".join(source.split())=="".join(result.split())
    print(clip,len(doc['rows']),doc['duration'],doc['seconds'],doc['peak_allocated'],flush=True)
