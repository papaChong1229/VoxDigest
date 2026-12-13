import requests,json,pathlib
r=requests.get("https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b12977",timeout=30)
r.raise_for_status()
data=r.json()
print(data["tag_name"])
for a in data["assets"]:
    if "win" in a["name"] and "cuda" in a["name"]:print(a["name"],a["size"],a["digest"])
pathlib.Path("runs/b12977.json").write_bytes(r.content)
