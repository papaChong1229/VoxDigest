from huggingface_hub import snapshot_download
snapshot_download("CohereLabs/cohere-transcribe-2.0",revision="e317dfd3fbb332e2478a9d8f6672a5a73731ce6b",allow_patterns=["*.json","*.safetensors","*.txt","*.model","*.jinja"])
