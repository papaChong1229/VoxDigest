from pathlib import Path
from huggingface_hub import hf_hub_download
from concurrent.futures import ThreadPoolExecutor
import json,re,subprocess,wave
from opencc import OpenCC
root=Path("runs/media")
name="L_R003S01C02"
src=(root/"test/TextGrid"/(name+".TextGrid")).read_text(encoding="utf8")
tiers=src.split('class = "IntervalTier"')[1:]
def fetch(i):
    return hf_hub_download("shenyunhang/AISHELL-4",f"test/wav/{name}/{i:09d}.wav",repo_type="dataset",revision="df062e4993eeb9873605f8c74d6fac1db0560799",local_dir=root,token=False)
cc=OpenCC("s2tw")
rows=[]
for i,t in enumerate(tiers):
    speaker=re.search('name = "(.*?)"',t)[1]
    intervals=re.findall(r'xmin = ([.\d]+)\s+xmax = ([.\d]+)\s+text = "(.*?)"',t)
    if i==0:
        chunks=[(float(a),float(b)) for a,b,_ in intervals if float(a)<245]
        duration=chunks[-1][1]
    for a,b,s in intervals:
        s=re.sub("<[^>]*>","",s).strip()
        if s and float(b)<=duration:rows.append(dict(start=float(a),end=float(b),speaker=speaker,text=cc.convert(s)))
print(len(chunks),duration,len(rows),len(set(r["speaker"] for r in rows)),flush=True)
with ThreadPoolExecutor(4) as pool, wave.open("runs/meeting.wav","wb") as w:
    w.setparams((1,2,16000,0,"NONE","NONE"))
    for (a,b),path in zip(chunks,pool.map(fetch,range(len(chunks)))):
        pcm=subprocess.check_output(["ffmpeg","-v","error","-i",path,"-af","pan=mono|c0=c0","-f","s16le","pipe:1"])
        n=round(b*16000)-round(a*16000)
        assert abs(len(pcm)//2-n)<4,(path,n,len(pcm)//2)
        w.writeframes((pcm+bytes(8))[:n*2])
Path("runs/meeting-ref.json").write_text(json.dumps(sorted(rows,key=lambda r:r["start"]),ensure_ascii=False,indent=2),encoding="utf8")
