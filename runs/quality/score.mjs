import {score} from '../../score.mjs'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
const read=path=>JSON.parse(readFileSync('runs/'+path+'.json'))
const results={}
for(const name of ['cv','mixed','meeting','dialogue','1113','1211']){
  if(!existsSync('runs/quality/'+name+'.json'))continue
  const obj=read('quality/'+name)
  results[name]={stats:obj.stats}
  if(!obj.base)continue
  const ref=read(name==='cv'?'ref':name+'-ref')
  const map=read(name+'-map')
  for(const key of ['base','alias','beam']){
    const s=score(ref.rows??ref,obj[key],map)
    results[name][key]=key==='beam'?s.cer:s
  }
}
console.log(JSON.stringify(results))
if(Object.keys(results).length===6)writeFileSync('runs/quality/scores.json',JSON.stringify(results,null,2))
