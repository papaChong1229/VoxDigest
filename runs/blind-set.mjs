import {randomInt} from 'node:crypto'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
const files=readdirSync('runs').filter(f=>/^blind-[0-9a-f-]+\.json$/.test(f))
if(files.length!==4)throw Error('incomplete set')
for(let i=files.length-1;i>0;i--){
  const j=randomInt(i+1)
  ;[files[i],files[j]]=[files[j],files[i]]
}
const data=files.map(file=>JSON.parse(readFileSync('runs/'+file)))
if(data.some(a=>a.length!==3))throw Error('missing cases')
writeFileSync('runs/anonymous.json',JSON.stringify(data,null,2),{flag:'wx'})
writeFileSync('runs/order.json',JSON.stringify(files),{flag:'wx'})
