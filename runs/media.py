from huggingface_hub import HfApi,hf_hub_download
from pathlib import Path
import os
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"]="1"
def get(path):
    return Path(hf_hub_download(repo,path,repo_type="dataset",revision=rev,local_dir="runs/media",token=False))
repo="JacobLinCool/TaiMECS"
rev="83f397e41840ba187cc6833e1320bd2e5fa858f1"
files=HfApi(token=False).list_repo_files(repo,repo_type="dataset",revision=rev)
for f in files:
    if "metadata" in f:
        import json
        clips=[json.loads(line) for line in get(f).read_text(encoding="utf8").splitlines()]
        for clip in [c for c in clips if c["source"]=="human"][:6]:get(clip["file_name"])
repo="shenyunhang/AISHELL-4"
rev="df062e4993eeb9873605f8c74d6fac1db0560799"
name="L_R003S01C02"
print(get("test/TextGrid/"+name+".TextGrid").read_bytes()[:190],flush=True)
get("test/TextGrid/"+name+".rttm")
api=HfApi(token=False)
paths=[f.path for f in api.list_repo_tree(repo,path_in_repo="test",repo_type="dataset",revision=rev)]
print(paths[:12],flush=True)
for folder in paths:
    if folder.endswith(("wav","flac")):
        audio=[f for f in api.list_repo_tree(repo,path_in_repo=folder,repo_type="dataset",revision=rev) if name in f.path]
        if audio and not hasattr(audio[0],"size"):
            audio=list(api.list_repo_tree(repo,path_in_repo=audio[0].path,repo_type="dataset",revision=rev))
        print([(f.path,f.size) for f in audio[:5]],flush=True)
        if audio: get(audio[0].path)
