from huggingface_hub import HfApi
api=HfApi(token=False)
for m in api.list_models(search="Qwen4-35B-A3B",filter="gguf",expand=["siblings"]):
    hits=[f.rfilename for f in m.siblings or [] if "KLX-IQ1_S" in f.rfilename.upper()]
    if hits: print(m.id,hits[:2])
