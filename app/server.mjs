import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {validateDictionary} from './terms.mjs'
import {bridge,sample,defaultPort} from './core.mjs'
import {meetingInstruction,summarizeMeeting} from './meeting.mjs'
import {audioLimit,transcribeUpload} from './audio.mjs'

const personalPath=fileURLToPath(new URL('../data/personal-glossary.json',import.meta.url))
function dictionary(path,request,send){
  // No await between comparing revisions and replacing the file in this local server.
  let current={revision:'empty',entries:[]}
  try{
    const {revision,entries}=JSON.parse(readFileSync(path,'utf8'))
    if(typeof revision!=='string'||!revision)throw Error()
    current={revision,entries:validateDictionary(entries)}
  }catch(e){
    if(e.code!=='ENOENT')return send(500,'無法讀取個人詞庫，已保留原檔。請檢查 data/personal-glossary.json。')
  }
  if(request.action==='read')return send(200,current)
  if(request.action!=='save')return send(400,'詞庫操作錯誤')
  if(request.revision!==current.revision)return send(409,'另一個分頁已修改詞庫。請關閉詞庫再重新開啟。')
  const next={revision:randomUUID(),entries:validateDictionary(request.entries)}
  const tmp=path+'.'+next.revision+'.tmp'
  try{
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(tmp,JSON.stringify(next,null,2),{flag:'wx',mode:0o600,flush:true})
    renameSync(tmp,path)
  }catch{
    try{unlinkSync(tmp)}catch{}
    return send(500,'無法儲存個人詞庫，請檢查本機空間與寫入權限。')
  }
  send(200,next)
}

export function app(port=defaultPort,convertItems,{transcribe=transcribeUpload,retryInvalid=false,dictionaryPath=personalPath}={}) {
  const api=bridge(port)
  let busy=false
  return createServer(async(req,res)=>{
    const host='127.0.0.1:'+req.socket.localPort
    const send=(status,value)=>{
      if(res.destroyed)return
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(value))
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; media-src blob:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host)) return send(403,'拒絕外部來源')
    try {
      if(req.method==='GET'){
        if(req.url==='/sample') return send(200,sample)
        if(req.url==='/models') return send(200,await api.models())
        if(req.url==='/workspace.css'){
          res.setHeader('Content-Type','text/css; charset=utf-8')
          return res.end(await readFile(new URL('./workspace.css',import.meta.url)))
        }
        if(req.url==='/'||req.url==='/ui.js'||req.url==='/terms.mjs'){
          const html=req.url==='/'
          res.setHeader('Content-Type',html?'text/html; charset=utf-8':'text/javascript; charset=utf-8')
          return res.end(await readFile(new URL(html?'index.html':req.url.slice(1),import.meta.url)))
        }
      }
      if(req.method==='POST'&&req.url==='/transcribe'){
        if(!req.headers.origin||req.headers['content-type']!=='application/octet-stream')
          return send(403,'請由本機介面匯入音檔')
        const size=Number(req.headers['content-length'])
        if(!Number.isSafeInteger(size)||size<=0)return send(400,'請選擇非空音檔')
        if(size>audioLimit)return send(413,'音檔超過 2 GiB，請先分段')
        if(busy)return send(409,'另一份會議仍在處理中，請稍後重試')
        busy=true
        const controller=new AbortController()
        res.once('close',()=>controller.abort())
        res.setHeader('Content-Type','application/x-ndjson; charset=utf-8')
        const emit=value=>{if(!res.destroyed)res.write(JSON.stringify(value)+'\n')}
        try{
          const doc=await transcribe(req,(stage,block,total)=>emit({stage,block,total}),controller.signal)
          emit({doc})
        }catch(e){
          emit({error:e.code?'音檔處理失敗，請檢查暫存空間和讀寫權限。':e.message})
        }finally{
          busy=false
          if(!res.destroyed)res.end()
        }
        return
      }
      const glossary=req.url==='/dictionary'
      if(req.method!=='POST'||(!glossary&&req.url!=='/summary')) return send(404,'找不到頁面')
      if(req.headers['content-type']!=='application/json'||!req.headers.origin) return send(403,'請由本機介面操作')
      if(busy&&!glossary) return send(409,'上一份摘要仍在處理')
      const chunks=[]
      let size=0
      for await(const chunk of req){
        if((size+=chunk.length)>(glossary?4000000:2000000)) return send(413,glossary?'詞庫過大':'逐字稿過大，請分段')
        chunks.push(chunk)
      }
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if(glossary)return dictionary(dictionaryPath,body,send)
      const {rows,model}=body
      if(busy) return send(409,'上一份摘要仍在處理')
      busy=true
      const controller=new AbortController()
      res.once('close',()=>controller.abort())
      const scoped=bridge(port,(url,options)=>fetch(url,{
        ...options,signal:AbortSignal.any([options.signal,controller.signal])
      }),meetingInstruction,retryInvalid)
      try {
        const summary=await summarizeMeeting(scoped,rows,model,controller.signal,{keepSections:true})
        if(convertItems){
          const count=summary.items.length
          const converted=await convertItems(summary.items.concat(summary.details??[]),controller.signal)
          summary.items=converted.slice(0,count)
          if(summary.details)summary.details=converted.slice(count)
        }
        send(200,summary)
      } finally {busy=false}
    } catch(e) {send(400,e.message==='fetch failed'?'無法連線至本機推論服務，請檢查 port '+port:e.message)}
  })
}
