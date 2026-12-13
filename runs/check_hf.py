import requests
from huggingface_hub import model_info, hf_hub_download
for name in ['CohereLabs/cohere-transcribe-2.0','CohereLabs/cohere-transcribe-2.0-nano','pyannote/speaker-diarization-community-1']:
    try:
        m=model_info(name)
        print(m.id,m.gated,m.used_storage,flush=True)
        print(hf_hub_download(name,'config.yaml' if 'pyannote' in name else 'config.json'))
    except Exception as e: print(str(e)[:250])
r=requests.get('https://datasets-server.huggingface.co/first-rows?dataset=OpenFormosa/common_voice_25_zh-TW&config=default&split=test',timeout=25)
print(r.status_code,r.text[:180])
if r.ok:
    import pathlib
    pathlib.Path('runs/cv.json').write_bytes(r.content)
