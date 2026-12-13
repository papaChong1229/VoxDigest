from huggingface_hub import HfApi
api=HfApi(token=False)
for m in api.list_models(search="Qwen4",filter="gguf",sort="downloads",limit=20):
    print(m.id)
