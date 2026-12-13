import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
const q=process.argv[2], meta=JSON.parse(readFileSync('runs/'+q+'.json'))
const get=async path=>{
  const r=await fetch('http://127.0.0.1:18458/'+path,{redirect:'error'})
  if(!r.ok)throw Error(String(r.status))
  return r.json()
}
const model='Qwen4-35B-A3B-'+q
const props=await get('props')
if(!(await get('v1/models')).data.some(m=>m.id===model))throw Error('model mismatch')
const template=props.chat_template
if(!template||props.default_generation_settings.n_ctx!==8192)throw Error('configuration mismatch')
const file='runs/qwen4.jinja'
if(!existsSync(file))writeFileSync(file,template,{flag:'wx'})
if(readFileSync(file,'utf8')!==template)throw Error('template mismatch')
const runtime={...meta,template:createHash('sha256').update(template).digest('hex'),build:12977,hardware:'RTX 5090',context:8192,parallel:1,reasoning:'off',seed:42,ngl:'auto'}
const log='runs/'+q+'-benchmark.json'
writeFileSync(log,JSON.stringify({runtime,status:'started'}),{flag:'wx'})
const monitor=spawn('nvidia-smi',['--query-gpu=memory.used','--format=csv,noheader,nounits','-lms','200'])
let samples='',output=''
monitor.stdout.on('data',b=>samples+=b)
const proc=spawn(process.execPath,['bench.mjs','18458',model,JSON.stringify(runtime)],{timeout:305000})
proc.stdout.on('data',b=>output+=b)
proc.stderr.pipe(process.stderr)
proc.on('close',code=>{
  monitor.kill()
  const values=samples.trim().split(/\s+/).map(Number).filter(n=>n>0)
  const result={runtime,code,peakDeviceMiB:values.length?Math.max(...values):null,samples:values.length,record:output.split(' ')[0]}
  writeFileSync(log,JSON.stringify(result,null,2))
  console.log(result.record,result.peakDeviceMiB)
  if(result.record)console.log(JSON.stringify(JSON.parse(readFileSync(result.record)).output??output))
  process.exitCode=code??1
})
