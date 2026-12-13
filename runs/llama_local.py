import requests,hashlib,pathlib,json,zipfile
root=pathlib.Path("runs/b12977")
root.mkdir(exist_ok=True)
for a in json.loads(pathlib.Path("runs/b12977.json").read_bytes())["assets"]:
    if not a["name"].endswith("win-cuda-13.5-x64.zip"): continue
    url=a["browser_download_url"]
    assert url.startswith("https://github.com/ggml-org/llama.cpp/releases/download/b12977/")
    path=root/a["name"]
    with requests.get(url,stream=True,timeout=60) as r:
        r.raise_for_status()
        with path.open("wb") as f:
            for block in r.iter_content(1024**2): f.write(block)
    with path.open("rb") as f:
        assert "sha256:"+hashlib.file_digest(f,"sha256").hexdigest()==a["digest"]
    print("Verified",path,flush=True)
    with zipfile.ZipFile(path) as z:z.extractall(root)
