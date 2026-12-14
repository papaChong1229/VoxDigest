import {bridge,instruction,sample,defaultPort} from '../app/core.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {mkdir,writeFile} from 'node:fs/promises'
const [port=defaultPort,model,runtime]=process.argv.slice(2)
const api=bridge(Number(port))
if(!model) console.log(await api.models())
else {
  if(!runtime) throw Error('Include engine version, pack, GPU, context and settings as third argument')
  await mkdir('runs',{recursive:true})
  const path='runs/'+randomUUID()+'.json'
  const record={date:new Date().toISOString(),model,runtime,port,node:process.version,
    sha256:createHash('sha256').update(JSON.stringify([sample,instruction])).digest('hex'),
    temperature:0,max_tokens:4096,sample}
  try {record.output=await api.summarize(sample,model)}
  catch(e){record.failure=e.cause?.code??e.message;process.exitCode=1}
  await writeFile(path,JSON.stringify(record,null,2),{flag:'wx'})
  console.log(path, record.failure??record.output)
}
