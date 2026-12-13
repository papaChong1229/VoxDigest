from huggingface_hub import HfApi
api=HfApi(token=False)
for name in ["KarLexAI/Qwen4-35B-A3B-GGUF"]:
    m=api.model_info(name,files_metadata=True)
    print(name,m.sha)
    for f in m.siblings:
        if "gguf" in f.rfilename:print(f.rfilename,f.size)
