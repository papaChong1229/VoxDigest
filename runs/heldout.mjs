import {bridge} from '../core.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const q=process.argv[2]
const model='Qwen4-35B-A3B-'+q
const api=bridge(18458)
const cases=[
  [['Mira','Redis migration 風險太高，這次先不遷移。'],['Mira','我會在週二交 Redis 的效能報告。'],['Ken','cache 清理還是要做，誰負責還沒定。'],['Mira','報告時間我更正一下，改到週四。']],
  [['Leo','有人提議全面改用 gRPC，先討論，沒有拍板。'],['Alice','這版決定繼續用 REST。'],['Leo','我不是要接這個工作，只是把建議帶來。']],
  [['Dana','已經決定不切換 BF16，保留原本的格式。'],['Ivan','請 Dana 負責驗證 FP32 的輸出，交付時間還沒定。'],['Dana','好，我負責這次驗證。']]
].map(lines=>lines.map(([speaker,text],i)=>({start:i,end:i+1,speaker,text})))
const props=await (await fetch('http://127.0.0.1:18458/props',{redirect:'error'})).json()
if(props.chat_template!==readFileSync('runs/qwen4.jinja','utf8')||props.default_generation_settings.n_ctx!==8192)throw Error('configuration mismatch')
const id=randomUUID()
writeFileSync('runs/'+q+'-key.json',JSON.stringify({id,model}),{flag:'wx'})
const records=[]
let ms=0
for(const rows of cases){
  try{
    const response=await api.summarize(rows,model)
    ms+=response.ms
    records.push({rows,items:response.items})
  }catch(e){records.push({rows,error:e.message})}
  writeFileSync('runs/blind-'+id+'.json',JSON.stringify(records,null,2))
}
console.log('Finished',id,ms)
