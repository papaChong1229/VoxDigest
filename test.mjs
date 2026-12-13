import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {app} from './server.mjs'
import {termGroups,personalReview,validateDictionary} from './terms.mjs'
const terms=termGroups(['Pass Two VRAM','pass two VRAN','Paste Two VRAN','Pace Two'].map(text=>({text})))
assert.deepEqual(terms.map(g=>g.map(v=>[v.text,[...v.ids]])),[
  [['Pass Two',[0,1]],['Paste Two',[2]],['Pace Two',[3]]],
  [['VRAM',[0]],['VRAN',[1,2]]]
])
assert.deepEqual(termGroups(['FP16 Pass Two','FP16 pass two','FP32 Pace，再談 Two'].map(text=>({text}))),[])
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
  assert.match((await fetch(origin+'/terms.mjs')).headers.get('content-type'),/javascript/)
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
for(const scenario of ['recover','invalid','length','disabled']){
  const attempts=[]
  const local=bridge(18458,async (url,options)=>{
    if(url.endsWith('/models'))return Response.json({data:[{id:model}]})
    attempts.push(JSON.parse(options.body))
    const valid=scenario==='recover'&&attempts.length===2
    const content=JSON.stringify([valid?item:{...item,sources:[sample.length+1]}])
    return Response.json({model,choices:[{finish_reason:scenario==='length'?'length':'stop',message:{content}}]})
  },undefined,scenario!=='disabled')
  const summary=local.summarize(sample,model)
  if(scenario==='recover')assert.deepEqual((await summary).items,[item])
  else await assert.rejects(summary,scenario==='length'?/未完成/:/來源編號/)
  assert.equal(attempts.length,['length','disabled'].includes(scenario)?1:2)
  assert.equal(attempts[0].response_format,undefined)
  if(attempts[1]){
    assert.deepEqual(attempts[1].response_format.json_schema.schema.items.properties.sources.items.enum,[1,2,3,4,5])
    assert.deepEqual(attempts[1].messages[1],attempts[0].messages[1])
  }
}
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
seen.length=0
const withDetails=await summarizeMeeting(notes,longRows,model,undefined,{keepSections:true})
assert.deepEqual(withDetails.items,merged.items)
assert.deepEqual(withDetails.details.map(i=>i.sources),[[2],[4],[5]])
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
const sections=await summarizeMeeting({async summarize(){
  return {items:[{...item,text:'字'.repeat(600),sources:[1]}]}
}},longRows,model,undefined,{keepSections:true})
assert.equal(sections.sectional,true)
assert.deepEqual(sections.items.map(i=>i.sources),[[1],[3],[5]])
const cancel=new AbortController()
cancel.abort()
await assert.rejects(summarizeMeeting(notes,sample,model,cancel.signal),{name:'AbortError'})
await assert.rejects(summarizeMeeting(notes,longRows,model,cancel.signal),{name:'AbortError'})
console.log('PASS: long transcript batching, source mapping, interruption and bounded merging')

import {transcribeUpload} from './audio.mjs'
import {readFile,writeFile,access,mkdtemp,unlink,rmdir} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
const personal={before:'V.R+',after:'VRAM',cues:['模型']}
const speech=[{text:'模型 v.r+ 和 V.R+，XV.R+ 不改'},{text:'V.R+'}]
const suggestions=personalReview(speech,[],[personal])
assert.deepEqual(suggestions.map(g=>g.edits.map(e=>e.at)),[[3,10]])
assert.deepEqual(personalReview(speech,suggestions,[]),[])
suggestions[0].edits[0].accepted=true
assert.equal(personalReview(speech,suggestions,[])[0].edits.length,1)
assert.equal(personalReview(speech,suggestions,[{...personal,after:'other'}])[0].edits[0].after,'VRAM')
assert.throws(()=>validateDictionary([personal,{...personal,before:'v.r+'}]),/已在詞庫/)
assert.throws(()=>validateDictionary([{...personal,before:''}]),/填寫/)
const tempWords=await mkdtemp(join(tmpdir(),'voxdigest-dict-'))
const dictionaryPath=join(tempWords,'words.json')
let wordServer
async function startWords(){
  wordServer=app(18458,undefined,{dictionaryPath})
  const origin='http://127.0.0.1:'+await listen(wordServer)
  return (body,from=origin)=>fetch(origin+'/dictionary',{method:'POST',
    headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)})
}
try{
  let post=await startWords()
  const read={action:'read'}
  assert.equal((await post(read,'https://example.org')).status,403)
  const initial=await (await post(read)).json()
  assert.deepEqual(initial.entries,[])
  const change={action:'save',revision:initial.revision,entries:[{...personal,raw:'not persisted'}]}
  assert.equal((await post({...change,entries:[personal,personal]})).status,400)
  const attempts=await Promise.all([post(change),post(change)])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
  await new Promise(resolve=>wordServer.close(resolve))
  post=await startWords()
  const saved=await (await post(read)).json()
  assert.deepEqual(saved.entries,[personal])
  assert.equal((await post({...change,entries:[]})).status,409)
  assert.equal((await post({...change,revision:saved.revision,entries:[]})).status,200)
  assert.deepEqual((await (await post(read)).json()).entries,[])
  await writeFile(dictionaryPath,'invalid')
  assert.equal((await post(change)).status,500)
  assert.equal(await readFile(dictionaryPath,'utf8'),'invalid')
  console.log('PASS: personal terms, history, persistence, origin, stale edits and damaged file')
}finally{
  wordServer?.close()
  await unlink(dictionaryPath).catch(e=>{if(e.code!=='ENOENT')throw e})
  await rmdir(tempWords)
}
let uploaded,blockUpload=false
const processing=Promise.withResolvers(),cancelled=Promise.withResolvers()
const audioServer=app(18458,undefined,{transcribe:(req,progress,signal)=>
  transcribeUpload(req,progress,signal,async(input,output,stage,abort)=>{
    uploaded=dirname(input)
    assert.equal(await readFile(input,'utf8'),'hello')
    stage('decode')
    if(blockUpload){
      processing.resolve()
      await new Promise(resolve=>abort.addEventListener('abort',resolve,{once:true}))
      abort.throwIfAborted()
    }
    stage('transcribe')
    stage('speakers')
    await writeFile(output,JSON.stringify({rows:sample,raw:[]}),{flag:'wx'})
  }).finally(()=>{if(signal.aborted)cancelled.resolve()})})
try{
  const origin='http://127.0.0.1:'+await listen(audioServer)
  const upload=(body='hello',from=origin,type='application/octet-stream',signal)=>
    fetch(origin+'/transcribe',{method:'POST',headers:{origin:from,'content-type':type},body,signal})
  assert.equal((await upload('hello','https://example.org')).status,403)
  assert.equal((await upload('hello',origin,'text/plain')).status,403)
  assert.equal((await upload('')).status,400)
  const home=await fetch(origin)
  assert.match(home.headers.get('content-security-policy'),/style-src 'self'/)
  assert.match(await home.text(),/選擇音檔/)
  assert.match((await fetch(origin+'/workspace.css')).headers.get('content-type'),/text\/css/)
  const response=await upload()
  assert.match(response.headers.get('content-type'),/ndjson/)
  const lines=(await response.text()).trim().split('\n').map(JSON.parse)
  assert.deepEqual(lines,[{stage:'decode'},{stage:'transcribe'},{stage:'speakers'},{doc:{rows:sample,raw:[]}}])
  await assert.rejects(access(uploaded),{code:'ENOENT'})
  blockUpload=true
  const stop=new AbortController()
  const pending=await upload('hello',origin,'application/octet-stream',stop.signal)
  await processing.promise
  assert.equal((await upload()).status,409)
  stop.abort()
  await assert.rejects(pending.text(),{name:'AbortError'})
  await Promise.race([cancelled.promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('cancel timeout')),5000).unref())])
  blockUpload=false
  const abortedDir=uploaded
  const retry=await upload()
  assert.equal(retry.status,200)
  await retry.text()
  await assert.rejects(access(abortedDir),{code:'ENOENT'})
  console.log('PASS: audio upload, progress, local origin, cancellation, busy state, temp cleanup')
}finally{audioServer.closeAllConnections();audioServer.close()}
