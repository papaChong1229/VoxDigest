import {bridge,sample,instruction} from '../app/core.mjs'
import {meetingInstruction,summarizeMeeting} from '../app/meeting.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
const model='Qwen4-35B-A3B-KLX-IQ1_S'
const cases={sample,correction:JSON.parse(readFileSync('runs/KLX-IQ1_S-correction.json')).rows,meeting:JSON.parse(readFileSync('runs/meeting-verified.json')).rows}
const prompts=[meetingInstruction+'\n逐項檢查待辦欄位：發言人說「我負責」或「我會做」時，owner 必須填該發言人的名稱。有明示期限時，due 必須填更正後的期限，不能只寫在 text。未指定才填 null。',
instruction+'\n「我有個想法」及隨後描述的方案，尚未明確採納前只列未決。徵詢現況不列待辦。已要求執行但人選未定的工作仍是待辦。第一人稱承諾以發言人為 owner，明示期限必填 due。合併分段筆記時，保留每項的 owner、due 及未決狀態，依更正更新，引用原項和更正段。請用正體字。',
instruction+'\n分開判斷執行與人選。只要已要求執行，即使人選未定也列待辦；若只是提出想法而尚未採納，連同細節均列未決。發言人以第一人稱承諾的工作須以該發言人為 owner。明示期限填入 due。彙整分段筆記必須保留各欄位及否定語意，引用更正前後的段落。']
for(const [i,prompt] of prompts.entries()){
  const api=bridge(18458,fetch,prompt)
  const log={prompt}
  try{
    for(const [name,rows] of Object.entries(cases)){
      const result=await summarizeMeeting(api,rows,model)
      log[name]=result
      const items=result.items
      console.log(i,name,items.map(x=>[x.kind,x.text.slice(0,11),x.owner,x.due]))
      if(name==='sample'&&!(items.some(x=>x.owner==='Amy'&&x.due?.includes('五'))&&items.some(x=>x.kind==='待辦'&&x.owner===null&&x.text.includes('資料'))&&items.some(x=>x.kind==='未決'&&x.text.includes('INT8'))))break
      if(name==='correction'&&!items.some(x=>x.owner==='Nora'&&x.due?.includes('五')&&x.sources.includes(1)&&x.sources.includes(22)))break
    }
  }catch(e){log.error=e.message}
  writeFileSync('runs/prompt-'+i+'.json',JSON.stringify(log,null,2),{flag:'wx'})
  if(log.meeting?.items.some(x=>x.kind==='未決'&&x.text.includes('登記'))&&!log.meeting.items.some(x=>x.kind==='待辦'&&x.text.includes('登記')))break
}
