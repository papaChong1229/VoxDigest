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
