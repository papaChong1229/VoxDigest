import {score} from '../../score.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
const read=p=>JSON.parse(readFileSync('runs/'+p+'.json'))
const stats={}
for(const name of ['cv','mixed','meeting','dialogue']){
  const reference=read(name==='cv'?'ref':name+'-ref')
  stats[name]=Object.fromEntries(Object.entries(read('lexicon/'+name)).map(([k,rows])=>[k,score(reference,rows,{}).cer]))
}
console.log(stats)
writeFileSync('runs/lexicon/scores.json',JSON.stringify(stats,null,2))
