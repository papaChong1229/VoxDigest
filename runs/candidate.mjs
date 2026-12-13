import {spawn} from 'node:child_process'
import {readFileSync,openSync,closeSync,existsSync} from 'node:fs'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
const q=process.argv[2],action=process.argv[3]??'measure'
if(!['UD-Q5_K_XL','UD-Q4_K_XL','UD-Q4_K_M','KLX-IQ1_S'].includes(q))throw Error('unknown variant')
const model='Qwen4-35B-A3B-'+q
const {files}=JSON.parse(readFileSync('runs/'+q+'.json'))
if(action==='measure'&&existsSync('runs/'+q+'-benchmark.json'))throw Error('already measured')
const args=['-m',files[0].path,'--host','127.0.0.1','--port','18458','-c','8192','-np','1','--reasoning','off','--jinja','-ngl','auto','--offline','--alias',model,'--cors-origins','localhost','--seed','42','--no-webui','--chat-template-file','runs/qwen4.jinja']
const log=openSync('runs/'+q+'-'+action+'.log','a')
const child=spawn('runs/b12977/llama-server.exe',args,{windowsHide:true,stdio:['ignore',log,log]})
closeSync(log)
const closed=once(child,'close')
try {
  let ready=false
  for(let i=0;i<300;i++){
    if(child.exitCode!==null)throw Error('load failed: '+child.exitCode)
    await delay(2000)
    const r=await fetch('http://127.0.0.1:18458/health',{redirect:'error',signal:AbortSignal.timeout(2000)}).catch(()=>null)
    if(r?.ok){ready=true;break}
  }
  if(!ready)throw Error('model not ready')
  console.log(q,'ready')
  const runner=spawn(process.execPath,['runs/'+action+'.mjs',q],{stdio:'inherit',windowsHide:true})
  const [code]=await once(runner,'close')
  process.exitCode=code??1
} finally {
  if(child.exitCode===null)child.kill()
  await closed
}
