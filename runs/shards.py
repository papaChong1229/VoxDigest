from huggingface_hub import HfApi
m=HfApi(token=False).model_info("unsloth/Qwen4-35B-A3B-GGUF",revision="3260a77d6f04ad2a5b227b1915b6a1d148140fad",files_metadata=True)
for f in m.siblings:
    if any(f.rfilename.startswith(q+"/") for q in ("UD-Q4_K_XL","UD-Q4_K_M","UD-Q5_K_XL")):print(f.rfilename,f.lfs.sha256)
