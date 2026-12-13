import os
os.environ["HF_HUB_DISABLE_TELEMETRY"]="1"
os.environ["PYANNOTE_METRICS_ENABLED"]="0"
from huggingface_hub import hf_hub_download
from huggingface_hub.errors import HfHubHTTPError
try:
    hf_hub_download("pyannote/speaker-diarization-community-1","config.yaml",force_download=True)
except HfHubHTTPError as exc:
    print("Model config",exc.response.status_code)
    raise SystemExit(1)
print("Community-1 config available",flush=True)
from pyannote.audio import Pipeline
p=Pipeline.from_pretrained("pyannote/speaker-diarization-community-1")
print(type(p).__name__)
