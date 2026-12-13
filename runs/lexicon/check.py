import json, sys
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
from terminology import review_terms
from opencc import OpenCC
regional=OpenCC("s2twp")
root=Path("runs/lexicon")
def rows(text):
    return [dict(text=text,start=0,end=1,speaker="A")]
def accepted(data,context=True):
    result=[dict(r) for r in data]
    review=review_terms(data,context=context)
    for g in review:
        s=g["source"].encode("utf-16-le")
        for e in reversed(g["edits"]):
            a=2*e["at"]
            b=a+len(e["before"].encode("utf-16-le"))
            assert s[a:b].decode("utf-16-le")==e["before"]
            s=s[:a]+e["after"].encode("utf-16-le")+s[b:]
        result[g["row"]]["text"]=s.decode("utf-16-le")
    return result,review
pairs=[
 ("請提供物件三四圖","請提供物件三視圖","三四圖是本書的頁碼"),
 ("前段工程師串接 API","前端工程師串接 API","節目分成前段和後段"),
 ("後段服務提供 API","後端服務提供 API","道路後段正在施工"),
 ("避免敏感個子外洩","避免敏感個資外洩","他的個子很高"),
 ("調教模型的效能","調校模型的效能","他擅長調教小馬"),
 ("GPU 的 VRAN 用量","GPU 的 VRAM 用量","VRAN 是通訊縮寫"),
 ("CWR2 影片放大","SeedVR2 影片放大","文件名稱為 CWR2"),
 ("清空瀏覽器 catch","清空瀏覽器 cache","程式執行了 catch 區塊"),
 ("安裝軟件","安裝軟體","箱內裝了軟件"),
 ("佔用內存","佔用記憶體","腦內存有回憶"),
 ("數據庫連線","資料庫連線","解釋數據庫這個詞"),
 ("播放視頻","播放影片","視頻是地區用語")]
stats={}
for context in [False,True]:
    pos=sum(accepted(rows(a),context)[0][0]["text"]==b for a,b,c in pairs)
    neg=sum(bool(accepted(rows(c),context)[1]) for a,b,c in pairs)
    stats[str(context)]=dict(positive=pos,negative=neg,n=len(pairs))
for name in ["cv","mixed","meeting","dialogue"]:
    data=json.loads(Path(f"runs/quality/{name}.json").read_bytes())["alias"]
    variants=dict(base=data,regional=[{**r,"text":regional.convert(r["text"])} for r in data],
                  accepted=accepted(data)[0])
    (root/(name+".json")).write_text(json.dumps(variants,ensure_ascii=False),encoding="utf8")
for day in ["20261211","20261113"]:
    path=Path("data/gui-check")
    doc=json.loads((path/(day+"-aligned.json")).read_bytes())
    _,review=accepted(doc['rows'])
    stats[day]=sum(len(g["edits"]) for g in review)
    doc['review']=review
    (path/(day+"-terms.json")).open("x",encoding="utf8").write(json.dumps(doc,ensure_ascii=False,indent=2))
print(stats)
(root/"controls.json").write_text(json.dumps(stats))
