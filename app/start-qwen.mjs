import {execFile,spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {bridge} from './core.mjs'
import {app} from './server.mjs'

const engine='models/llama.cpp-b12977/llama-server.exe'
const model='Qwen4-35B-A3B-KLX-IQ1_S'
const weights='models/qwen4-KLX-IQ1_S/'+model+'.gguf'
const port=18458
const opencc='.venv/Scripts/opencc.exe'
const server=app(port,convertItems,{retryInvalid:true})
let child,stopping=false

function convertItems(items,signal){
  // Keep speaker identifiers and source links untouched. No transcript in argv.
  return new Promise((resolve,reject)=>{
    const proc=execFile(opencc,['-c','s2tw'],{
      windowsHide:true,timeout:30000,signal,env:{...process.env,PYTHONUTF8:'1'}
    },(error,stdout)=>{
      if(error)return reject(Error('本機繁中轉換失敗，請檢查 OpenCC。'))
      try{
        const converted=JSON.parse(stdout)
        if(converted.length!==items.length)throw Error('轉換後的筆記數量不符')
        resolve(items.map((item,i)=>({...item,text:converted[i][0],due:converted[i][1]})))
      }catch(e){reject(e)}
    })
    proc.stdin.on('error',reject)
    proc.stdin.end(JSON.stringify(items.map(item=>[item.text,item.due])))
  })
}

function stop(error){
  if(stopping)return
  stopping=true
  if(error){
    console.error(error.message)
    process.exitCode=1
  }
  server.close()
  server.closeAllConnections()
  if(child?.pid&&child.exitCode===null)child.kill()
}

async function start(){
  if(!existsSync(engine)||!existsSync(weights))throw Error('找不到本機 Qwen4 或 llama.cpp，請參閱 README。')
  if(!existsSync(opencc))throw Error('請先在 .venv 安裝 requirements.txt。')
  console.log('正在載入本機 Qwen4，請等候核對頁網址。')
  child=spawn(engine,['-m',weights,'--host','127.0.0.1','--port',String(port),
    '--offline','--cors-origins','localhost','--no-webui','--alias',model,
    '-c','8192','-np','1','--reasoning','off','--jinja','-ngl','auto','--seed','42'],
    {stdio:'inherit',windowsHide:true})
  child.once('error',stop)
  child.once('exit',code=>stop(Error('本機模型已停止，結束碼 '+code)))
  const api=bridge(port)
  const deadline=Date.now()+600000
  while(!stopping&&Date.now()<deadline){
    await delay(1000)
    if(stopping)return
    const ids=await api.models().catch(()=>[])
    if(!ids.length)continue
    if(!ids.includes(model))throw Error('18458 已有其他模型，請先確認連接埠。')
    if(stopping)return
    server.once('error',stop)
    server.listen(8765,'127.0.0.1',()=>{
      const url='http://127.0.0.1:8765'
      console.log('VoxDigest '+url+'  (Ctrl+C 停止)')
      if(process.argv.includes('--open'))execFile('explorer.exe',[url],{windowsHide:true},()=>{})
    })
    return
  }
  if(!stopping)throw Error('模型載入逾時，請檢查可用記憶體。')
}

process.once('SIGINT',()=>stop())
process.once('SIGTERM',()=>stop())
start().catch(stop)
