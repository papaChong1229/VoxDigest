from pathlib import Path
import requests, json, wave, subprocess, os
os.environ["HF_HUB_DISABLE_TELEMETRY"]="1"
from huggingface_hub import snapshot_download
p=Path("runs")
rows=[]
speakers={}
with wave.open(str(p/"cv.wav"),"wb") as w:
    w.setparams((1,2,16000,0,"NONE","NONE"))
    data=requests.get("https://datasets-server.huggingface.co/rows?dataset=OpenFormosa/common_voice_25_zh-TW&config=default&split=test&offset=0&length=10",timeout=40).json()
    for item in data["rows"]:
        r=item["row"]
        url=r["audio"][0]["src"]
        from urllib.parse import urlparse
        print(url.split("?")[0][:150],flush=True)
        assert urlparse(url).scheme=="https" and urlparse(url).hostname.endswith(".huggingface.co")
        res=requests.get(url,timeout=20)
        assert res.ok,res.status_code
        pcm=subprocess.run(["ffmpeg","-v","error","-f","mp3","-i","pipe:0","-ar","16000","-ac","1","-f","s16le","pipe:1"],input=res.content,stdout=subprocess.PIPE,check=True).stdout
        start=w.tell()/16000
        w.writeframes(pcm)
        rows.append(dict(start=start,end=w.tell()/16000,speaker=speakers.setdefault(r["client_id"],"voice"+str(len(speakers))),text=r["sentence"]))
(p/"ref.json").write_text(json.dumps(rows,ensure_ascii=False),encoding="utf8")
(p/"map.json").write_text("{}")
print(len(rows),len(speakers),rows[-1]["end"],flush=True)
