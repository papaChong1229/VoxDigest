import {readFileSync} from 'node:fs'
import {bridge,parseSummary} from '../app/core.mjs'
import {meetingInstruction} from '../app/meeting.mjs'
const {rows}=JSON.parse(readFileSync('data/gui-check/20261211-test1.json'))
let groups=[],batch=[],bytes=2
for(const row of rows){
  const {speaker,text}=row
  const size=Buffer.byteLength(JSON.stringify({id:batch.length+1,speaker,text}))+1
  if(bytes+size>3200){groups.push(batch);batch=[];bytes=2}
  batch.push(row);bytes+=size
}
groups.push(batch)
console.log(groups.map(x=>x.length))
let raw
const api=bridge(18458,async (url,options)=>{
  const r=await fetch(url,options)
  if(options.body)raw=(await r.clone().json()).choices[0].message.content
  return r
},meetingInstruction,true)
for(let i=22;i<23;i++){
  try{const res=await api.summarize(groups[i],'Qwen4-35B-A3B-KLX-IQ1_S');console.log(i,'ok',res.items.map(x=>x.sources))}
  catch(e){
    console.log(i,e.message)
    for(const item of JSON.parse(raw.replace(/^```json|\s*```$/g,''))){
      try{parseSummary(JSON.stringify([item]),groups[i].length)}
      catch{console.log(item.kind,Object.keys(item),typeof item.owner,typeof item.due,item.sources,groups[i].length)}
    }
    break
  }
}
