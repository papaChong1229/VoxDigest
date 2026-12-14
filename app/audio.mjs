import {spawn} from 'node:child_process'
import {mkdtemp,open,readFile,unlink,rmdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {validate} from './core.mjs'

export const audioLimit=2*1024**3
const python=fileURLToPath(new URL('../.venv/Scripts/python.exe',import.meta.url))
const script=fileURLToPath(new URL('./transcribe.py',import.meta.url))

function recognize(input,output,progress,signal){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const worker=spawn(python,['-B','-X','utf8',script,input,output,'--gui'],{
      windowsHide:true,stdio:['ignore','pipe','pipe'],
      env:{...process.env,HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_PROGRESS_BARS:'1'}
    })
    const abort=()=>worker.kill()
    signal.addEventListener('abort',abort,{once:true})
    let stage='decode',diagnostic=''
    createInterface({input:worker.stdout}).on('line',line=>{
      if(['decode','transcribe','speakers'].includes(line)){
        stage=line
        progress(line)
      }
      const block=/^block (\d+) (\d+)$/.exec(line)
      if(block)progress('transcribe',Number(block[1]),Number(block[2]))
    })
    worker.stderr.setEncoding('utf8')
    worker.stderr.on('data',s=>{diagnostic=(diagnostic+s).slice(-3000)})
    worker.once('error',()=>reject(Error('無法啟動轉錄，請檢查專案的 .venv 環境。')))
    worker.once('close',code=>{
      signal.removeEventListener('abort',abort)
      if(signal.aborted)return reject(signal.reason)
      if(code===0)return resolve()
      if(diagnostic.includes('No speech detected'))return reject(Error('沒有辨識到人聲，請確認錄音內容。'))
      if(/out of memory/i.test(diagnostic))return reject(Error('記憶體不足，請關閉其他占用 GPU 的程式或縮短音檔。'))
      reject(Error({
        decode:'無法讀取錄音，請確認音檔格式及 FFmpeg。',
        transcribe:'語音轉錄失敗，請確認本機 Cohere 模型與音訊內容。',
        speakers:'講者分離或時間對齊失敗，請檢查 Community-1 快取或換用較短片段。'
      }[stage]))
    })
  })
}

export async function transcribeUpload(request,progress,signal,run=recognize){
  const dir=await mkdtemp(join(tmpdir(),'voxdigest-'))
  const input=join(dir,'audio')
  const output=join(dir,'result.json')
  try{
    const file=await open(input,'wx',0o600)
    try{
      let size=0
      for await(const chunk of request){
        signal.throwIfAborted()
        size+=chunk.length
        if(size>audioLimit)throw Error('音檔超過 2 GiB，請先分段。')
        await file.writeFile(chunk)
      }
      if(!size)throw Error('音檔是空的，請重新選取。')
    }finally{await file.close()}
    signal.throwIfAborted()
    await run(input,output,progress,signal)
    const doc=JSON.parse(await readFile(output,'utf8'))
    validate(doc.rows)
    return doc
  }finally{
    for(const path of [input,output]){
      try{await unlink(path)}catch(error){if(error.code!=='ENOENT')throw error}
    }
    await rmdir(dir)
  }
}
