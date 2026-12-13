import requests,json,os
from pathlib import Path
from huggingface_hub import HfApi
name="CAiRE/ASCEND"
meta=HfApi(token=False).dataset_info(name)
print(meta.sha,meta.card_data.get("license"),[f.rfilename for f in meta.siblings[:5]],flush=True)
endpoint="https://datasets-server.huggingface.co/rows"
query=dict(dataset=name,config="main",split="test",offset=0,length=60)
r=requests.get(endpoint,params=query,timeout=40)
if not r.ok:print(r.status_code,r.text[:250]);raise SystemExit(1)
rows=[e["row"] for e in r.json()["rows"]]
from collections import defaultdict
pool=defaultdict(list)
session=[]
for offset in range(0,min(1200,r.json()["num_rows_total"]),100):
    page=requests.get(endpoint,params={**query,"length":100,"offset":offset},timeout=30)
    page.raise_for_status()
    for e in page.json()["rows"]:
        row=e["row"]
        if row["session_id"]==1:
            row["start"]=float(row["path"].split("_")[-2])
            session.append(row)
        if row["language"]=="mixed" and 3<row["duration"]<13:
            pool[(row["original_speaker_id"],row["session_id"],row["topic"])].append(row)
    if len([k for k,v in pool.items() if len(v)>=4])>=3:break
print([(k,len(v)) for k,v in pool.items()])
print(rows[0]["path"][-75:])
session.sort(key=lambda r:r["start"])
print([(x["original_speaker_id"],x["start"],x["duration"],x["transcription"][:10]) for x in session[:8]],flush=True)
print(len(session),session[-1]["start"])
def quality(group):
    return min(sum(x["duration"] for x in group if x["original_speaker_id"]==s and x["language"]=="mixed") for s in (3,17))
choices=[[x for x in session if t<=x["start"] and x["start"]+x["duration"]<=t+100] for t in range(0,int(session[-1]["start"])-100,5)]
picked=max(choices,key=quality)
print(len(picked),picked[0]["start"],quality(picked),flush=True)
assert quality(picked)>0 and len(picked)<=70
import numpy as np, soundfile as sf, io, subprocess, concurrent.futures
from opencc import OpenCC
from urllib.parse import urlparse
cc=OpenCC("s2tw")
def decode(x):
    url=x["audio"][0]["src"]
    assert urlparse(url).hostname=="datasets-server.huggingface.co"
    res=requests.get(url,timeout=25)
    assert res.ok,res.status_code
    audio=subprocess.check_output(["ffmpeg","-v","error","-i","pipe:0","-ar","16000","-ac","1","-f","f32le","pipe:1"],input=res.content)
    return np.frombuffer(audio,dtype="<f4")
out=np.zeros(16000*101,dtype=np.float32)
ref=[]
with concurrent.futures.ThreadPoolExecutor(3) as workers:
    for x,a in zip(picked,workers.map(decode,picked)):
        start=round((x["start"]-picked[0]["start"])*16000)
        assert abs(len(a)/16000-x["duration"])<0.1
        out[start:start+len(a)]+=a
        ref.append(dict(start=start/16000,end=(start+len(a))/16000,speaker=str(x["original_speaker_id"]),text=cc.convert(x["transcription"]),id=x["id"]))
sf.write("runs/dialogue.wav",out/max(1,float(np.max(np.abs(out)))),16000)
Path("runs/dialogue-ref.json").write_text(json.dumps(ref,ensure_ascii=False,indent=2),encoding="utf8")
