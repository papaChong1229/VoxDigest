import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {bridge,sample,defaultPort} from './core.mjs'
import {meetingInstruction,summarizeMeeting} from './meeting.mjs'
import {audioLimit,transcribeUpload} from './audio.mjs'

export function app(port=defaultPort,convertItems,{transcribe=transcribeUpload,retryInvalid=false}={}) {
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
      if(req.method!=='POST'||req.url!=='/summary') return send(404,'找不到頁面')
      if(req.headers['content-type']!=='application/json'||!req.headers.origin) return send(403,'請由本機介面操作')
      if(busy) return send(409,'上一份摘要仍在處理')
      const chunks=[]
      let size=0
      for await(const chunk of req){
        if((size+=chunk.length)>2000000) return send(413,'逐字稿過大，請分段')
        chunks.push(chunk)
      }
      const {rows,model}=JSON.parse(Buffer.concat(chunks).toString())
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
