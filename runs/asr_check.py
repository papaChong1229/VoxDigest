import os,sys,json,time
from pathlib import Path
os.environ["HF_HUB_OFFLINE"]="1"
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"app"))
from transcribe import read_pcm,decode,group
import numpy as np,torch
model="CohereLabs/cohere-transcribe-2.0"
audio=np.frombuffer(read_pcm(Path(sys.argv[1])),dtype="<f4").copy()
t=time.monotonic()
with torch.inference_mode():
    words,raw=decode(audio,"cuda",model)
result=dict(rows=group(words,[]),raw=raw,device="cuda",model=model,duration=len(audio)/16000,seconds=time.monotonic()-t,peak_allocated=torch.cuda.max_memory_allocated())
with open(sys.argv[2],"x",encoding="utf8") as out:
    json.dump(result,out,ensure_ascii=False,indent=2)
print(result)
