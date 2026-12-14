import {bridge} from '../app/core.mjs'
import {meetingInstruction,summarizeMeeting} from '../app/meeting.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
const q=process.argv[2]
const model='Qwen4-35B-A3B-'+q
const api=bridge(18458,fetch,meetingInstruction)
const cases={
  meeting:JSON.parse(readFileSync('runs/meeting-verified.json')).rows,
  correction:[
    {speaker:'Nora',text:'我負責整理 Kafka 壓力測試報告，原訂這週二交付。'},
    ...Array.from({length:20},(_,i)=>({speaker:'Hank',text:'第'+(i+1)+'項例行檢查已完成。這是驗證用的背景資料，和交付時間無關。關於現有流程，團隊討論了日誌輪替、測試環境的容量與使用頻率。'})),
    {speaker:'Nora',text:'更正我前面提的 Kafka 壓力測試報告交付期限，確定從這週二改成這週五，仍由我負責。'}
  ].map((r,i)=>({...r,start:i,end:i+1}))
}
for(const [name,rows] of Object.entries(cases)){
  const calls=[]
  const traced={async summarize(batch,model){
    const reply=await api.summarize(batch,model)
    calls.push({count:batch.length,items:reply.items,usage:reply.usage})
    return reply
  }}
  const evidence={rows,calls}
  try{
    evidence.result=await summarizeMeeting(traced,rows,model)
    console.log(name,calls.length,JSON.stringify(evidence.result.items))
  }catch(e){evidence.failure=e.message;console.error(e.message);process.exitCode=1}
  writeFileSync('runs/'+q+'-'+name+'.json',JSON.stringify(evidence,null,2),{flag:'wx'})
}
