import {validate} from '../app/core.mjs'
const chars=rows=>Array.from(rows.map(r=>r.text).join('').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,''))
export function score(reference,hypothesis,mapping){
  const a=chars(validate(reference))
  const b=Array.isArray(hypothesis)&&!hypothesis.length ? [] : chars(validate(hypothesis))
  if(!a.length||a.length*b.length>50000000)throw Error('請使用非空短片段評測')
  const d=Uint32Array.from({length:b.length+1},(_,i)=>i)
  for(const [i,c] of a.entries()){
    let prev=d[0]
    d[0]=i+1
    for(let j=1;j<=b.length;j++){
      const old=d[j]
      d[j]=Math.min(prev+Number(c!==b[j-1]),old+1,d[j-1]+1)
      prev=old
    }
  }
  let correct=0,total=0
  for(const r of reference){
    if(r.end<=r.start)throw Error('參考段落須有時長')
    const t=(r.start+r.end)/2
    if(reference.filter(x=>x.start<=t&&x.end>t).length!==1)continue
    total++
    const hits=hypothesis.filter(x=>x.start<=t&&x.end>t)
    if(hits.length===1&&Object.hasOwn(mapping,hits[0].speaker)&&mapping[hits[0].speaker]===r.speaker)correct++
  }
  return {cer:d[b.length]/a.length,correct,total,midpointAccuracy:total?correct/total:null}
}
