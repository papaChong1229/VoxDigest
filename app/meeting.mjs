import {instruction,validate} from './core.mjs'

export const meetingInstruction=instruction+`
只有明確要求執行或有人承諾的事才是待辦。詢問現況、徵求意見、說明目標不代表指派工作。
「我有個想法」、「建議」、「考慮」及後續描述的整套做法，在有人明確採納前一律列未決，不列待辦或決議。
短段落可能是同一句話的片段，請連續閱讀。「未辨識」及「分段筆記」不是人名。
合併分段筆記時保留原本的未決狀態，除非後文明確拍板。更正事項同時引用原項與更正來源。
判斷時分開看「是否要做」和「誰來做」：已說要做、只是人選未定，必須輸出 kind「待辦」、owner 為 null，絕不能因尚未指派而列為未決。只有是否執行尚待決定的方案才列未決。輸出前確認所有敘述使用臺灣繁體中文字形。
逐項檢查待辦欄位：發言人說「我負責」或「我會做」時，owner 必須填該發言人的名稱。有明示期限時，due 必須填更正後的期限，不能只寫在 text。未指定才填 null。`

// Bound the actual JSON sent to the model, including escaped strings and IDs.
// Leave room for the system prompt, chat template and 4096 output tokens.
function batches(entries) {
  const groups=[]
  let batch=[], bytes=2
  for(const entry of entries){
    const {speaker,text}=entry.row
    const size=Buffer.byteLength(JSON.stringify({id:batch.length+1,speaker,text}))+1
    if(size+2>3200)throw Error('單段文字過長，請拆成較短段落後重試')
    if(bytes+size>3200){
      groups.push(batch)
      batch=[]
      bytes=2
    }
    batch.push(entry)
    bytes+=size
  }
  if(batch.length)groups.push(batch)
  return groups
}

export async function summarizeMeeting(api,rows,model,signal,{keepSections=false}={}){
  signal?.throwIfAborted()
  validate(rows)
  let groups=batches(rows.map((row,i)=>({row,sources:[i+1]})))
  if(groups.length===1)return api.summarize(rows,model)
  const start=performance.now()
  let details
  while(true){
    const items=[]
    for(const batch of groups){
      signal?.throwIfAborted()
      const result=await api.summarize(batch.map(entry=>entry.row),model)
      for(const item of result.items){
        const ids=item.sources.flatMap(id=>batch[id-1].sources)
        items.push({...item,sources:[...new Set(ids)].sort((a,b)=>a-b)})
      }
    }
    if(groups.length===1)return {model,ms:Math.round(performance.now()-start),items,details}
    // Intermediate items are chronological evidence, not new speaker identities.
    const entries=items.map(({kind,text,owner,due,sources})=>({
      row:{start:0,end:0,speaker:'分段筆記',text:JSON.stringify({kind,text,owner,due})},
      sources
    }))
    const next=batches(entries)
    if(next.length>=groups.length){
      if(keepSections)return {model,ms:Math.round(performance.now()-start),items,details,sectional:true}
      throw Error('分段筆記無法縮短，請分開整理這份逐字稿')
    }
    if(keepSections&&!details)details=items
    groups=next
  }
}
