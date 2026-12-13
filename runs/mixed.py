from pathlib import Path
import json,subprocess,wave
p=Path("runs/media")
rows=[]
with wave.open("runs/mixed.wav","wb") as w:
    w.setparams((1,2,16000,0,"NONE","NONE"))
    for item in [json.loads(x) for x in (p/"metadata.jsonl").read_text(encoding="utf8").splitlines()][:6]:
        assert item["source"]=="human"
        pcm=subprocess.check_output(["ffmpeg","-v","error","-i",str(p/item["file_name"]),"-ar","16000","-ac","1","-f","s16le","pipe:1"])
        start=w.tell()/16000
        w.writeframes(pcm)
        rows.append(dict(start=start,end=w.tell()/16000,speaker="TaiMECS",text=item["text"]))
        w.writeframes(bytes(32000))
Path("runs/mixed-ref.json").write_text(json.dumps(rows,ensure_ascii=False),encoding="utf8")
