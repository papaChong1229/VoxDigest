import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {bridge,sample,defaultPort} from './core.mjs'
import {meetingInstruction,summarizeMeeting} from './meeting.mjs'

export function app(port=defaultPort,convertItems) {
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
    res.setHeader('Content-Security-Policy',"default-src 'self'; media-src blob:; style-src 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host)) return send(403,'拒絕外部來源')
    try {
      if(req.method==='GET'){
        if(req.url==='/sample') return send(200,sample)
        if(req.url==='/models') return send(200,await api.models())
        if(req.url==='/'||req.url==='/ui.js'){
          const html=req.url==='/'
          res.setHeader('Content-Type',html?'text/html; charset=utf-8':'text/javascript; charset=utf-8')
          return res.end(await readFile(new URL(html?'index.html':'ui.js',import.meta.url)))
        }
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
      }),meetingInstruction)
      try {
        const summary=await summarizeMeeting(scoped,rows,model,controller.signal)
        if(convertItems)summary.items=await convertItems(summary.items,controller.signal)
        send(200,summary)
      } finally {busy=false}
    } catch(e) {send(400,e.message==='fetch failed'?'無法連線至本機推論服務，請檢查 port '+port:e.message)}
  })
}
