import {readFileSync,writeFileSync} from 'node:fs'
const origin='http://127.0.0.1:8765'
const [model]=await (await fetch(origin+'/models')).json()
const sample=await (await fetch(origin+'/sample')).json()
for(const [name,rows] of Object.entries({
  sample,meeting:JSON.parse(readFileSync('runs/meeting-verified.json')).rows,
  correction:JSON.parse(readFileSync('runs/KLX-IQ1_S-correction.json')).rows
})){
  const res=await fetch(origin+'/summary',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({model,rows})})
  const result=await res.json()
  console.log(name,res.status,result.items?.map(i=>[i.kind,i.text.slice(0,38),i.owner,i.due,i.sources[0],i.sources.at(-1)])??result)
  writeFileSync('runs/live-'+process.argv[2]+'-'+name+'.json',JSON.stringify({model,rows,result},null,2),{flag:'wx'})
}
