export function validateDictionary(entries){
  if(!Array.isArray(entries)||entries.length>1000)throw Error('詞庫最多可儲存 1,000 筆')
  const seen=new Set()
  const valid=s=>typeof s==='string'&&s.length>0&&s.length<=80&&s.trim()===s&&!/[\x00-\x1f]/.test(s)
  return entries.map(({before,after,cues})=>{
    if(!valid(before)||!valid(after)||before===after)throw Error('請填寫不同的原詞和正確用詞，各限 80 字')
    if(!Array.isArray(cues)||cues.length>10||!cues.every(valid))throw Error('最多 10 個提示詞，各限 80 字')
    const key=before.toLowerCase()
    if(seen.has(key))throw Error('這個原詞已在詞庫中，請編輯原有項目')
    seen.add(key)
    return {before,after,cues:[...new Set(cues)]}
  })
}

export function personalReview(rows,review,entries){
  const existing=new Map(review.map(g=>[g.row,g]))
  const rules=entries.map(({before,after,cues})=>{
    const literal=before.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
    const left=/^[A-Za-z0-9]/.test(before)?'(?<![A-Za-z0-9])':''
    const right=/[A-Za-z0-9]$/.test(before)?'(?![A-Za-z0-9])':''
    return {pattern:new RegExp(left+literal+right,'gi'),after,cues}
  })
  const merged=[]
  for(const [row,r] of rows.entries()){
    const group=existing.get(row)
    const source=group?.source??r.text
    const previous=group?.edits??[]
    const edits=previous.filter(e=>e.accepted)
    if(!rules.length&&!previous.length)continue
    const candidates=[]
    for(const {pattern,after,cues} of rules){
      for(const match of source.matchAll(pattern)){
        const before=match[0],at=match.index
        if(before===after)continue
        const sides=[source.slice(Math.max(0,at-48),at),source.slice(at+before.length,at+before.length+48)]
        const found=cues.filter(c=>sides.some(s=>s.toLowerCase().includes(c.toLowerCase())))
        if(cues.length&&!found.length)continue
        candidates.push({at,before,after,cues:found,reason:'個人詞庫'})
      }
    }
    // Keep accepted history first, then prefer longer personal matches over built-ins.
    candidates.sort((a,b)=>b.before.length-a.before.length||a.at-b.at)
    const occupied=new Uint8Array(source.length)
    for(const e of edits)occupied.fill(1,e.at,e.at+e.before.length)
    for(const e of candidates.concat(previous.filter(e=>!e.accepted&&e.reason!=='個人詞庫'))){
      const end=e.at+e.before.length
      if(occupied.subarray(e.at,end).includes(1))continue
      occupied.fill(1,e.at,end)
      edits.push(e)
    }
    if(edits.length)merged.push({row,source,edits:edits.sort((a,b)=>a.at-b.at)})
  }
  return structuredClone(merged)
}

// A shared following word is evidence for review, never a replacement rule.
export function termGroups(rows){
  const buckets=new Map()
  function record(key,text,index){
    if(!buckets.has(key))buckets.set(key,new Map())
    const forms=buckets.get(key),lower=text.toLowerCase()
    if(!forms.has(lower))forms.set(lower,{text,ids:new Set()})
    forms.get(lower).ids.add(index)
  }
  for(const [i,row] of rows.entries()){
    const words=[...row.text.matchAll(/[a-zA-Z0-9]+/g)]
    for(const [j,match] of words.entries()){
      const word=match[0]
      if(/^[A-Z][A-Z0-9]{3,9}$/.test(word)){
        for(let k=1;k<word.length;k++){
          if(/[A-Z]/.test(word[k]))record(word.slice(0,k)+'*'+word.slice(k+1),word,i)
        }
      }
      const next=words[j+1]
      if(!next||!/^[a-zA-Z]{4,12}$/.test(word)||!/^[a-zA-Z]{3,12}$/.test(next[0]))continue
      if(!/^[ \t]+$/.test(row.text.slice(match.index+word.length,next.index)))continue
      record(word.slice(0,2).toLowerCase()+' '+next[0].toLowerCase(),word+' '+next[0],i)
    }
  }
  const groups=[]
  for(const forms of buckets.values()){
    if(forms.size<2||forms.size>5)continue
    const variants=[...forms.values()]
    if(!variants.some(v=>v.ids.size>1))continue
    const lengths=variants.map(v=>v.text.length)
    if(Math.max(...lengths)-Math.min(...lengths)>1)continue
    groups.push(variants)
  }
  return groups
}
