from huggingface_hub import HfApi
import requests
for id in ["shenyunhang/AISHELL-4","JacobLinCool/TaiMECS"]:
    m=HfApi(token=False).dataset_info(id,files_metadata=True)
    print(m.id,m.sha,m.card_data.get("license") if m.card_data else "",len(m.siblings))
    print([(f.rfilename,f.size) for f in m.siblings[:8]])
    print(requests.get("https://datasets-server.huggingface.co/splits",params=dict(dataset=id),timeout=20).text[:500])
