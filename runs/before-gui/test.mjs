import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {app} from './server.mjs'
import {bridge,parseSummary,sample,validate,defaultPort} from './core.mjs'
const listen=s=>new Promise((ok,no)=>s.once('error',no).listen(0,'127.0.0.1',()=>ok(s.address().port)))
const item={kind:'待辦',text:'測試 ONNX Runtime FP16',owner:'Amy',due:'下週五',sources:[2,4,5]}
const model='fixture-only'
let responseModel=model
let stop='stop',calls=0,received
let hold
const fake=createServer(async(req,res)=>{
  if(req.url==='/v1/models') return res.end(JSON.stringify({data:[{id:model}]}))
  if(req.url!=='/v1/chat/completions')return res.writeHead(404).end()
  let body=''
  req.setEncoding('utf8')
  for await(const b of req)body+=b
  received=JSON.parse(body)
  calls++
  if(hold){
    const {started,closed}=hold
    hold=null
    res.once('close',closed)
    started()
    return
  }
  res.end(JSON.stringify({model:responseModel,choices:[{finish_reason:stop,message:{content:JSON.stringify([item])}}]}))
})
const port=await listen(fake)
const server=app(port)
try {
  const json=async response=>JSON.parse(await response.text())
  const origin='http://127.0.0.1:'+await listen(server)
  const post=(id=model,from=origin)=>fetch(origin+'/summary',{method:'POST',
    headers:{origin:from,'content-type':'application/json'},body:JSON.stringify({rows:sample,model:id})})
  assert.match(await (await fetch(origin)).text(),/逐字稿/)
  assert.deepEqual(await json(await fetch(origin+'/sample')),sample)
  assert.deepEqual(await json(await fetch(origin+'/models')),[model])
  assert.equal((await post(model,'http://example.org')).status,403)
  assert.equal((await post('wrong')).status,400)
  assert.equal(calls,0)
  assert.deepEqual((await json(await post())).items,[item])
  assert.equal(JSON.parse(received.messages[1].content)[3].text,sample[3].text)
  assert.equal(received.model,model)
  assert.match(received.messages[0].content,/有人明確採納前一律列未決/)
  for (responseModel of [undefined,'other']) assert.equal((await post()).status,400)
  responseModel=model
  stop='length'
  assert.equal((await post()).status,400)
  stop='stop'
  const started=Promise.withResolvers(),closed=Promise.withResolvers()
  hold={started:started.resolve,closed:closed.resolve}
  const client=new AbortController()
  const pending=fetch(origin+'/summary',{method:'POST',signal:client.signal,
    headers:{origin,'content-type':'application/json'},body:JSON.stringify({rows:sample,model})})
  const deadline=new Promise((_,reject)=>setTimeout(()=>reject(Error('cancel timeout')),5000).unref())
  await Promise.race([started.promise,deadline])
  client.abort()
  await assert.rejects(pending,{name:'AbortError'})
  await Promise.race([closed.promise,deadline])
  assert.equal((await post()).status,200)
  assert.throws(()=>validate([{...sample[0],end:-1}]))
  assert.equal(defaultPort,18457)
  assert.throws(()=>bridge('8080'))
  for(const sources of [[],[0],[1.5],[6]])assert.throws(()=>parseSummary(JSON.stringify([{...item,sources}]),5))
  console.log('PASS: local HTTP, model selection, source checks, truncation, origin, transcript')
}finally{fake.close();server.close()}

import {score} from './score.mjs'
const ref=[{start:0,end:1,text:'測試AB',speaker:'林'}]
assert.deepEqual(score(ref,ref,{林:'林'}),{cer:0,correct:1,total:1,midpointAccuracy:1})
assert.equal(score(ref,[{...ref[0],text:'測試AC'}],{}).cer,0.25)
assert.equal(score(ref,ref,{林:'張'}).midpointAccuracy,0)
assert.deepEqual(score(ref,[],{}),{cer:1,correct:0,total:1,midpointAccuracy:0})
assert.throws(()=>score([],ref,{}))
assert.throws(()=>score(ref,{},{}))
assert.throws(()=>score(ref,[{...ref[0],text:''}],{}))
const mixed=[...ref,{start:1,end:2,text:'ＦＰ１６。',speaker:'王'}]
assert.deepEqual(score(mixed,[...ref,{start:1,end:2,text:'fp 16',speaker:'B'}],{林:'林',B:'王'}),
  {cer:0,correct:2,total:2,midpointAccuracy:1})
assert.deepEqual(score(mixed,ref,{林:'林'}),{cer:0.5,correct:1,total:2,midpointAccuracy:0.5})
const overlap=[...ref,{...ref[0],speaker:'王'}]
assert.deepEqual(score(overlap,overlap,{}),{cer:0,correct:0,total:0,midpointAccuracy:null})
assert.equal(score(ref,overlap,{林:'林'}).midpointAccuracy,0)
console.log('PASS: CER and speaker midpoint controls')

import {summarizeMeeting} from './meeting.mjs'
const longRows=sample.map(r=>({...r,text:r.text+'測'.repeat(460)}))
const seen=[]
const notes={async summarize(rows,id){
  seen.push(rows)
  assert.equal(id,model)
  if(seen.length===4)return {items:[{...item,sources:[3,1,2,1]}]}
  return {items:[{...item,sources:[rows.length]}]}
}}
const merged=await summarizeMeeting(notes,longRows,model)
assert.deepEqual(seen.slice(0,3).flat(),longRows)
assert.deepEqual(merged.items[0].sources,[2,4,5])
assert.equal(JSON.parse(seen[3][0].text).owner,'Amy')
assert.equal(merged.items[0].due,'下週五')
await assert.rejects(summarizeMeeting(notes,[{...ref[0],text:'長'.repeat(2000)}],model),/單段文字/)
let processed=0
await assert.rejects(summarizeMeeting({async summarize(){
  if(++processed===2)throw Error('中斷')
  return {items:[{...item,sources:[1]}]}
}},longRows,model),/中斷/)
assert.equal(processed,2)
await assert.rejects(summarizeMeeting({async summarize(){
  return {items:[{...item,text:'字'.repeat(600),sources:[1]}]}
}},longRows,model),/無法縮短/)
const cancel=new AbortController()
cancel.abort()
await assert.rejects(summarizeMeeting(notes,sample,model,cancel.signal),{name:'AbortError'})
await assert.rejects(summarizeMeeting(notes,longRows,model,cancel.signal),{name:'AbortError'})
console.log('PASS: long transcript batching, source mapping, interruption and bounded merging')
