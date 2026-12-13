import os, sys, json, time
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",HF_HUB_DISABLE_PROGRESS_BARS="1")
sys.path.insert(0,str(Path.cwd()))
import transcribe as t
import torch,numpy as np
from transformers import AutoProcessor,AutoModelForSpeechSeq2Seq
from opencc import OpenCC
from pyannote.audio import Pipeline
from huggingface_hub import snapshot_download
out=Path('runs/quality')
cc=OpenCC('s2tw')
snap=snapshot_download('CohereLabs/cohere-transcribe-2.0',local_files_only=True,allow_patterns=["*.json","*.safetensors","*.txt","*.model","*.jinja"])
print(snap.split(os.sep)[-1],torch.__version__,flush=True)
p=AutoProcessor.from_pretrained(snap)
vocab=p.alignment_tokenizer.get_vocab()
m=AutoModelForSpeechSeq2Seq.from_pretrained(snap,dtype=torch.bfloat16).to('cuda').eval()
dia=Pipeline.from_pretrained('pyannote/speaker-diarization-community-1').to(torch.device('cuda'))
@torch.inference_mode()
def run(name):
    public=not name.isdigit()
    path=Path('runs',name+'.wav') if public else next(Path('data/gui-check').glob('2026'+name+'*.mp3'))
    audio=np.frombuffer(t.read_pcm(path),dtype='<f4').copy()
    duration=len(audio)/16000
    turns=sorted((s.start,s.end,label) for s,label in dia({'waveform':torch.from_numpy(audio)[None,:],'sample_rate':16000}).exclusive_speaker_diarization)
    words=[[],[]]
    raw=[]
    beam=[]
    for i in range(0,len(audio),2880000):
        batch=p.apply_transcription_request(audio[i:i+2880000],language='zh').to('cuda',dtype=m.dtype)
        output=m.generate(**batch,return_alignment_logits=True)
        texts=p.decode(output.sequences,skip_special_tokens=True)
        raw.append(dict(offset=i/16000,transcripts=texts))
        for target,mapped in zip(words,[texts,t.alignment_texts(texts,vocab,cc.convert)]):
            res=t.align_texts(p,texts,output.alignment_logits,batch,mapped)
            assert not res.get('unaligned_words')
            for chunk in res['chunks']:
                a,b=chunk['timestamp']
                target.append((i/16000+a,i/16000+b,chunk['text']))
        if public:
            ids=m.generate(**batch,num_beams=4)
            beam.extend(p.decode(ids,skip_special_tokens=True))
    rows=[t.transcript_rows(w,turns,raw,duration) for w in words]
    compact=lambda x:''.join(x.split())
    expected=compact(''.join(cc.convert(''.join(b['transcripts'])) for b in raw))
    for data in rows:
        assert compact(''.join(r['text'] for r in data))==expected
        assert all(0<=r['start']<=r['end']<=duration+.1 for r in data)
        assert all(x['start']<=y['start'] for x,y in zip(data,data[1:]))
    stats=[dict(rows=len(a),unknown=sum(r['speaker']=='未辨識' for r in a),chars=sum(c.isalnum() for r in a if r['speaker']=='未辨識' for c in r['text'])) for a in rows]
    print(name,stats,flush=True)
    result=dict(stats=stats)
    if public:
        result.update(base=rows[0],alias=rows[1],beam=[dict(start=0,end=duration,text=cc.convert(''.join(beam)),speaker='-')])
    (out/(name+'.json')).write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
for name in sys.argv[1:] or ['cv','mixed','meeting','dialogue','1113','1211']:
    print('start',name,flush=True)
    run(name)
