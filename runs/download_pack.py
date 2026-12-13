from pathlib import Path
import os, sys, hashlib, json
os.environ["HF_HUB_DISABLE_TELEMETRY"]="1"
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"]="1"
from huggingface_hub import HfApi,hf_hub_download
q=sys.argv[1]
assert q in ("KLX-IQ1_S","UD-Q4_K_XL","UD-Q5_K_XL","UD-Q4_K_M")
vendor,rev=("KarLexAI","d92d79d5bcbe5028d3f296d3abb23cb4aaa572dd") if q.startswith("KLX") else ("unsloth","3260a77d6f04ad2a5b227b1915b6a1d148140fad")
repo=vendor+"/Qwen4-35B-A3B-GGUF"
files=[f for f in HfApi(token=False).model_info(repo,revision=rev,files_metadata=True).siblings if f.rfilename.endswith(".gguf") and q in f.rfilename]
assert len(files)==(1 if vendor=="KarLexAI" else 2)
root=Path("runs/qwen-packs")/q
verified=[]
for f in files:
    print(f.rfilename,f.size,flush=True)
    if q=="UD-Q4_K_M" and "00002-of-00002" in f.rfilename:
        source=json.loads(Path("runs/UD-Q4_K_XL.json").read_bytes())["files"][1]
        assert source["sha256"]==f.lfs.sha256
        target=root/f.rfilename
        if not target.exists():
            target.hardlink_to(source["path"])
        path=str(target.resolve())
    else:
        path=hf_hub_download(repo,f.rfilename,revision=rev,local_dir=root,token=False)
    with open(path,"rb") as fp:
        digest=hashlib.file_digest(fp,"sha256").hexdigest()
    assert digest==f.lfs.sha256
    verified.append(dict(path=str(path),sha256=digest,bytes=f.size))
    print("verified",digest,flush=True)
Path("runs",q+".json").write_text(json.dumps(dict(repo=repo,revision=rev,files=verified),indent=2))
