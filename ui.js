import {termGroups,personalReview,validateDictionary} from './terms.mjs'

const $=id=>document.getElementById(id)
const add=(box,tag,text,cls)=>{
  const el=document.createElement(tag)
  el.textContent=text
  if(cls)el.className=cls
  box.append(el)
  return el
}
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const label=s=>/^SPEAKER_\d+$/.test(s)?'講者 '+(Number(s.slice(8))+1):s
let rows=[],review=[],original,result,duration,url,source,controller,started,timer
let phase='',info='',modelRequest
const steps=['讀取音檔','轉錄語音與對齊時間','分辨講者','整理會議重點']

function status(text,error=false){
  $('notice').hidden=!text
  $('notice').classList.toggle('error',error)
  $('status').textContent=text
}
function progress(i,suffix=''){
  phase=steps[i]+suffix
  $('stages').hidden=false
  for(const [n,el] of [...$('stages').children].entries()){
    el.className=n<i?'done':n===i?'current':''
  }
  tick()
}
function tick(){
  if(phase)status('正在'+phase+'…　已用 '+stamp(Math.floor((Date.now()-started)/1000)))
}
async function api(path,body,signal){
  const response=await fetch(path,body?{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{signal})
  const data=await response.json()
  if(!response.ok)throw Error(data)
  return data
}
async function connect(){
  $('connect').disabled=true
  const previous=$('models').value
  try{
    const ids=await api('/models')
    $('models').replaceChildren()
    for(const id of ids)add($('models'),'option',id)
    if(ids.includes(previous))$('models').value=previous
    else if(ids.length>1)$('models').prepend(new Option('請選擇模型','',true,true))
    $('connection').textContent=ids.length>1?'選擇摘要模型':'本機模型就緒'
    $('light').className='ready'
  }catch{
    $('models').replaceChildren(new Option('尚未連線',''))
    $('connection').textContent='摘要模型離線'
    $('light').className=''
  }finally{$('connect').disabled=!!controller}
}
function locked(value){
  for(const el of document.querySelectorAll('#edits input,#edits .remember,#applyTerms,#dictionary'))el.disabled=value
  for(const id of ['audio','choose','new','attach','sound','models','load','sample','file','go','connect','retry'])$(id).disabled=value
  $('cancel').hidden=!value
}
async function action(fn){
  if(controller)return
  controller=new AbortController()
  const {signal}=controller
  locked(true)
  $('retry').hidden=true
  started=Date.now()
  timer=setInterval(tick,1000)
  try{await fn(signal)}catch(e){
    if(result)renderNotes()
    const message=signal.aborted?'已取消處理':e.message==='Failed to fetch'?'本機服務連線中斷，請確認啟動視窗仍開啟。':e.message
    status(message+(rows.length&&!result?'　逐字稿已保留，可下載或重新整理重點。':''),true)
    $('retry').hidden=!source||!!rows.length
    if(rows.length&&!result)$('notes').textContent='尚未完成摘要。可直接重新整理重點，不需再次轉錄。'
    $('stages').hidden=true
  }finally{
    phase=''
    clearInterval(timer)
    controller=null
    locked(false)
  }
}
function playback(file){
  const player=$('player')
  player.pause()
  if(url)URL.revokeObjectURL(url)
  url=null
  player.removeAttribute('src')
  if(file)player.src=url=URL.createObjectURL(file)
  player.hidden=!file
  $('sound').textContent=file?'更換回聽音檔':'附加錄音回聽'
  player.load()
}
function reset(title,file){
  rows=[]
  review=[]
  result=original=duration=undefined
  source=file
  info=''
  $('empty').hidden=true
  $('work').hidden=$('new').hidden=false
  $('results').hidden=$('go').hidden=$('save').hidden=$('exportText').hidden=$('stages').hidden=true
  $('rows').replaceChildren()
  $('blocks').replaceChildren()
  $('notes').replaceChildren()
  $('title').textContent=title
  $('meta').textContent=file?(file.size/1048576).toFixed(1)+' MB':''
  playback(file)
  status('')
  window.scrollTo(0,0)
}
let segments=[]
function drawRows(){
  $('rows').replaceChildren()
  segments=[]
  const people=[...new Set(rows.map(r=>r.speaker))]
  const split=$('separate').checked||$('speakers').value==='未辨識'
  for(let i=0;i<rows.length;i++){
    const r=rows[i]
    const box=add($('rows'),'article','')
    link(box,i)
    const speaker=add(box,'b',label(r.speaker),'speaker')
    speaker.dataset.tone=r.speaker==='未辨識'?'unknown':String(people.indexOf(r.speaker)%4)
    const end=add(box,'small','')
    const paragraph=add(box,'p','')
    const append=j=>{
      const span=add(paragraph,'span',rows[j].text)
      span.dataset.row=j
      if(rows[j].speaker==='未辨識'){
        span.className='uncertain'
        span.title='講者未辨識'
      }
      segments.push(span)
    }
    append(i)
    while(!split&&r.start!=null&&r.speaker!=='未辨識'&&rows[i+1]?.speaker==='未辨識'&&
      rows[i+1].text.length<=4&&rows[i+2]?.speaker===r.speaker&&rows[i+2].end-r.start<=45&&
      rows[i+2].start-rows[i].end<=1){
      append(++i)
      append(++i)
    }
    if(rows[i].end!=null)end.textContent='至 '+stamp(rows[i].end)
  }
  filter()
}
function filter(){
  const q=$('search').value.trim().toLowerCase(),who=$('speakers').value
  let hits=0
  for(const el of $('rows').children){
    const p=el.querySelector('p')
    el.hidden=!!(who&&rows[p.firstChild.dataset.row].speaker!==who)||!p.textContent.toLowerCase().includes(q)
    if(!el.hidden)hits++
  }
  $('none').hidden=hits>0
  $('count').textContent=hits+' 段'
}
function jump(i){
  if(segments[i].closest('article').hidden){
    $('search').value=$('speakers').value=''
    drawRows()
  }
  const el=segments[i]
  $('rows').querySelector('.on')?.classList.remove('on')
  el.classList.add('on')
  el.scrollIntoView({block:'center',behavior:'smooth'})
  if(url&&rows[i].start!=null){
    $('player').currentTime=rows[i].start
    $('player').play().catch(()=>{if(!controller)status('無法播放，請確認瀏覽器支援此錄音格式。',true)})
  }
}
function link(box,i){
  const t=rows[i].start
  const b=add(box,'button',t==null?'#'+(i+1):stamp(t),'time')
  b.title='前往第 '+(i+1)+' 段'
  b.onclick=()=>jump(i)
}
function editedText({source,edits}){
  let cursor=0,text=''
  for(const {at,before,after,accepted} of edits){
    if(!Number.isSafeInteger(at)||at<cursor||typeof before!=='string'||!before.trim()||
      typeof after!=='string'||!after.trim()||!source.startsWith(before,at)||
      (accepted!==undefined&&typeof accepted!=='boolean'))throw Error('術語位置或內容有誤')
    text+=source.slice(cursor,at)+(accepted?after:before)
    cursor=at+before.length
  }
  return text+source.slice(cursor)
}
function validateReview(entries,data){
  const seen=new Set()
  if(!Array.isArray(entries))throw Error('術語資料有誤')
  for(const entry of entries){
    if(!Number.isInteger(entry?.row)||!data[entry.row]||seen.has(entry.row)||
      typeof entry.source!=='string'||!Array.isArray(entry.edits)||
      entry.edits.some(e=>typeof e?.reason!=='string'||!Array.isArray(e.cues)||e.cues.some(c=>typeof c!=='string'))||
      editedText(entry)!==data[entry.row].text)throw Error('術語資料與逐字稿不符')
    seen.add(entry.row)
  }
}
let dictionary,editing=-1,saving=false,termDraft=[],lexRequest
function lexMessage(text,error=false){
  $('lexMessage').textContent=text
  $('lexMessage').classList.toggle('error',error)
}
async function readDictionary(signal){
  try{
    const loaded=await api('/dictionary',{action:'read'},signal)
    signal.throwIfAborted()
    dictionary=loaded
    $('lexWarning').hidden=true
    return true
  }catch(error){
    if(signal.aborted)return false
    dictionary=null
    $('lexWarning').hidden=false
    lexMessage(error.message,true)
    return false
  }
}
function editWord(index=-1,word=dictionary?.entries[index]){
  editing=index
  $('heard').value=word?.before??''
  $('preferred').value=word?.after??''
  $('cueWords').value=word?.cues.join('、')??''
  $('cancelEdit').hidden=index<0
  $('saveWord').textContent=index<0?'儲存到詞庫':'儲存變更'
  $('heard').focus()
}
function listWords(){
  const list=$('lexList'),query=$('findWord').value.trim().toLowerCase()
  list.replaceChildren()
  const entries=dictionary?.entries??[]
  $('lexCount').textContent='已儲存 '+entries.length+' 筆'
  for(const [i,word] of entries.entries()){
    if(![word.before,word.after,...word.cues].some(s=>s.toLowerCase().includes(query)))continue
    const item=add(list,'article','')
    const desc=add(item,'div','')
    add(desc,'b',word.before+' → '+word.after)
    add(desc,'small',word.cues.join('、')||'不限上下文')
    const buttons=add(item,'div','','buttons')
    add(buttons,'button','編輯').onclick=()=>{lexMessage('');editWord(i)}
    add(buttons,'button','刪除','remove').onclick=()=>{
      if(confirm('從個人詞庫刪除「'+word.before+' → '+word.after+'」？已套用的逐字稿不會改變。'))
        saveWords(entries.filter((_,j)=>i!==j),'已刪除這筆詞語。')
    }
  }
  if(!list.children.length)add(list,'small',entries.length?'沒有符合的詞語。':'尚未新增詞語。')
}
function refreshTerms(){
  if(!rows.length)return
  const open=$('terms').open
  showTerms(termDraft)
  $('terms').open=open
}
async function openDictionary(word){
  $('settingsPanel').open=false
  $('findWord').value=''
  $('lexList').replaceChildren()
  $('lexCount').textContent=''
  $('lexForm').inert=true
  editWord(-1,null)
  lexMessage('正在讀取詞庫…')
  $('lexicon').showModal()
  lexRequest=new AbortController()
  const ok=await readDictionary(lexRequest.signal)
  if(!ok||!$('lexicon').open)return
  $('lexForm').inert=false
  const index=word?dictionary.entries.findIndex(e=>e.before.toLowerCase()===word.before.toLowerCase()):-1
  editWord(index,index<0?word:dictionary.entries[index])
  lexMessage(index<0?'':'這個原詞已在詞庫，可直接編輯。')
  listWords()
  refreshTerms()
}
async function saveWords(entries,message){
  if(saving||!dictionary)return
  saving=true
  $('lexForm').inert=$('lexList').inert=$('closeLex').disabled=true
  try{
    dictionary=await api('/dictionary',{action:'save',revision:dictionary.revision,entries:validateDictionary(entries)})
    $('findWord').value=''
    editWord(-1,null)
    listWords()
    refreshTerms()
    lexMessage(message)
  }catch(e){lexMessage(e.message,true)}
  finally{
    saving=false
    $('lexForm').inert=$('lexList').inert=$('closeLex').disabled=false
  }
}
$('dictionary').onclick=()=>openDictionary()
$('closeLex').onclick=()=>$('lexicon').close()
$('lexicon').oncancel=e=>{if(saving)e.preventDefault()}
$('lexicon').onclose=()=>{if(!$('lexicon').open)lexRequest?.abort()}
$('findWord').oninput=listWords
$('cancelEdit').onclick=()=>{editWord(-1,null);lexMessage('')}
$('lexForm').onsubmit=e=>{
  e.preventDefault()
  const word={before:$('heard').value.trim(),after:$('preferred').value.trim(),
    cues:$('cueWords').value.split(/[、,，]/).map(s=>s.trim()).filter(Boolean)}
  const entries=dictionary.entries.slice()
  entries[editing<0?entries.length:editing]=word
  saveWords(entries,'已儲存。符合的用詞會列在「術語核對」。')
}
function showTerms(previous=[]){
  const groups=termGroups(rows)
  const draft=personalReview(rows,review,dictionary?.entries??[])
  termDraft=draft
  const pending=new Map(previous.map(g=>[g.row,g.edits]))
  const changed=()=>draft.some(g=>editedText(g)!==rows[g.row].text)
  const count=draft.reduce((n,g)=>n+g.edits.length,0)
  $('terms').hidden=!groups.length&&!count
  $('terms').open=false
  $('termCount').textContent='術語核對（'+count+' 筆建議、'+groups.length+' 組相近寫法）'
  $('edits').replaceChildren()
  $('applyTerms').hidden=true
  for(const entry of draft){
    for(const edit of entry.edits){
      const box=add($('edits'),'article','')
      const refs=add(box,'div','','refs')
      link(refs,entry.row)
      const label=add(refs,'label','')
      const check=add(label,'input','')
      const old=pending.get(entry.row)?.find(x=>x.at===edit.at&&x.before===edit.before&&x.after===edit.after)
      if(old)edit.accepted=!!old.accepted
      check.type='checkbox'
      check.checked=!!edit.accepted
      check.disabled=!!controller
      add(label,'span',edit.before+' → '+edit.after)
      add(box,'small',[edit.reason,...edit.cues].join(' · '))
      const known=dictionary?.entries.some(e=>e.before.toLowerCase()===edit.before.toLowerCase())
      const remember=add(refs,'button',known?'編輯詞庫':'加入詞庫','remember')
      remember.disabled=!!controller
      remember.onclick=()=>openDictionary(edit)
      check.onchange=()=>{
        edit.accepted=check.checked
        $('applyTerms').hidden=!changed()
      }
    }
  }
  $('applyTerms').hidden=!changed()
  $('applyTerms').onclick=()=>action(signal=>summarize(signal,draft))
  $('variants').replaceChildren()
  for(const group of groups){
    const box=add($('variants'),'article','')
    for(const variant of group){
      const refs=add(box,'div','','refs')
      add(refs,'b',variant.text)
      for(const i of variant.ids)link(refs,i)
    }
  }
}
async function show(doc,title,file){
  const data=doc.rows??doc,raw=doc.raw
  if(!Array.isArray(data)||!data.length||data.some((r,i)=>typeof r?.text!=='string'||!r.text.trim()||
    typeof r.speaker!=='string'||!r.speaker.trim()||!(r.start==null&&r.end==null||
    Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.start>=0&&r.end>=r.start&&(!i||r.start>=data[i-1].start))))throw Error('請檢查逐字稿格式')
  if(raw!=null&&(!Array.isArray(raw)||raw.some(b=>!Number.isFinite(b?.offset)||b.offset<0||
    !Array.isArray(b.transcripts)||b.transcripts.some(s=>typeof s!=='string'))))throw Error('請檢查辨識原文格式')
  if(doc.result!=null&&(!Array.isArray(doc.result.items)||!doc.result.items.length||
    (doc.result.details!=null&&!Array.isArray(doc.result.details))||
    doc.result.items.concat(doc.result.details??[]).some(item=>!['決議','待辦','未決','重點'].includes(item?.kind)||
      typeof item.text!=='string'||!item.text.trim()||![item.owner,item.due].every(v=>v==null||typeof v==='string')||
      !Array.isArray(item.sources)||!item.sources.length||
      item.sources.some(id=>!Number.isInteger(id)||id<1||id>data.length))))throw Error('請檢查摘要格式與引用編號')
  validateReview(doc.review??[],data)
  await readDictionary(controller.signal)
  controller.signal.throwIfAborted()
  if(!file)reset(title)
  review=doc.review??[]
  $('reviewWarning').hidden=doc.reviewUnavailable!==true
  rows=data
  original=raw
  duration=doc.duration
  const people=[...new Set(rows.map(r=>r.speaker))]
  const known=people.filter(s=>!['未標記','未辨識'].includes(s))
  info=[Number.isFinite(doc.duration)?stamp(doc.duration):'',known.length?known.length+' 個講者標籤':'',rows.length+' 段逐字稿'].filter(Boolean).join('　·　')
  $('meta').textContent=info
  $('results').hidden=$('go').hidden=$('save').hidden=$('exportText').hidden=false
  $('save').textContent='下載逐字稿'
  $('go').textContent='整理重點'
  $('original').hidden=!raw?.length
  $('original').open=false
  for(const block of raw??[]){
    add($('blocks'),'b',stamp(block.offset)+' 起')
    add($('blocks'),'p',block.transcripts.join(''))
  }
  $('search').value=''
  $('speakers').replaceChildren(new Option('全部講者',''))
  for(const s of people)$('speakers').append(new Option(label(s),s))
  $('reading').hidden=!people.includes('未辨識')
  $('separate').checked=false
  drawRows()
  showTerms()
  $('notes').textContent='按「整理重點」產生附來源的會議筆記。'
  if(doc.result){
    result=doc.result
    renderNotes()
    if(!result.sectional)status('已載入完整紀錄。附加原錄音即可點選時間回聽。')
  }
}
async function summarize(signal,draft){
  progress(3)
  $('notes').textContent='正在整理決議、待辦與未決事項…'
  await modelRequest
  if(!$('models').value)await connect()
  signal.throwIfAborted()
  const model=$('models').value
  if(!model){
    $('settingsPanel').open=true
    throw Error('請在右上角連線並選擇本機摘要模型。')
  }
  const pending=rows.slice()
  for(const entry of draft??[])pending[entry.row]={...rows[entry.row],text:editedText(entry)}
  const next=await api('/summary',{model,rows:pending.map(({start,end,text,speaker})=>({start:start??0,end:end??0,text,speaker}))},signal)
  signal.throwIfAborted()
  if(draft){
    rows=pending
    review=draft
    drawRows()
    showTerms()
  }
  result=next
  renderNotes()
}
function renderNotes(){
  $('notes').replaceChildren()
  function note(parent,item){
    const box=add(parent,'article','')
    add(box,'b',item.kind,'tag').dataset.kind=item.kind
    add(box,'p',item.text)
    if(item.kind==='待辦')add(box,'div',(item.owner??'未指派')+'　·　'+(item.due??'未指定期限'),'owner')
    const refs=add(box,'div','','refs')
    add(refs,'small','來源')
    for(const id of item.sources.slice(0,4))link(refs,id-1)
    if(item.sources.length>4){
      const more=add(box,'details','','more')
      add(more,'summary','其餘 '+(item.sources.length-4)+' 段來源')
      const rest=add(more,'div','','refs')
      for(const id of item.sources.slice(4))link(rest,id-1)
    }
  }
  for(const item of result.items)note($('notes'),item)
  if(result.details?.length){
    const timeline=add($('notes'),'details','','more')
    add(timeline,'summary','依時間查看分段筆記（'+result.details.length+' 項）')
    add(timeline,'small','以下為合併前的筆記，可能包含重複內容或後來更正的說法。')
    for(const item of [...result.details].sort((a,b)=>a.sources[0]-b.sources[0]))note(timeline,item)
  }
  $('stages').hidden=true
  $('save').textContent='下載完整紀錄'
  $('go').textContent='重新整理重點'
  status(result.sectional?'已按段整理 '+result.items.length+' 項重點，跨段決議與更正請回聽核對。':
    '已完成 '+result.items.length+' 項重點。點選時間可回到逐字稿核對。')
}
async function importAudio(file,signal){
  if(!file.size||file.size>2*1024**3)throw Error('請選取非空、大小不超過 2 GiB 的音檔。')
  if(!/\.(mp3|wav|m4a|flac|ogg|aac|mp4|webm|opus|aiff?|wma|mkv)$/i.test(file.name))throw Error('不支援此檔案格式，請選擇音檔。')
  reset(file.name,file)
  progress(0)
  const response=await fetch('/transcribe',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file,signal})
  if(!response.ok)throw Error(await response.json())
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer='',doc
  while(true){
    const {value,done}=await reader.read()
    if(done)break
    buffer+=value
    const lines=buffer.split('\n')
    buffer=lines.pop()
    for(const line of lines){
      const event=JSON.parse(line)
      if(event.error)throw Error(event.error)
      if(event.stage)progress({decode:0,transcribe:1,speakers:2}[event.stage],
        event.total>1?'（第 '+event.block+' / '+event.total+' 段）':'')
      if(event.doc)doc=event.doc
    }
  }
  if(!doc)throw Error('轉錄未完成，請重試。')
  await show(doc,file.name,file)
  await summarize(signal)
}
function choose(input,fn){
  $(input).onchange=()=>{
    const file=$(input).files[0]
    $(input).value=''
    if(file&&!controller)action(signal=>fn(file,signal))
  }
}
$('choose').onclick=$('new').onclick=()=>$('audio').click()
$('retry').onclick=()=>action(signal=>importAudio(source,signal))
$('cancel').onclick=()=>controller?.abort()
$('go').onclick=()=>action(summarize)
$('load').onclick=()=>$('file').click()
$('sound').onclick=()=>$('attach').click()
$('connect').onclick=()=>{modelRequest=connect()}
$('sample').onclick=()=>action(async signal=>show(await api('/sample',null,signal),'部署討論 · 範例會議'))
$('search').oninput=filter
$('speakers').onchange=$('separate').onchange=drawRows
choose('audio',importAudio)
choose('attach',playback)
choose('file',async f=>{
  const text=await f.text()
  const doc=/\.txt$/i.test(f.name)?text.split(/\r?\n/).filter(s=>s.trim()).map(text=>({speaker:'未標記',text})):JSON.parse(text)
  await show(doc,f.name)
})
document.addEventListener('dragover',e=>e.preventDefault())
document.addEventListener('drop',e=>e.preventDefault())
$('drop').ondragover=()=>$('drop').classList.add('hover')
$('drop').ondragleave=()=>$('drop').classList.remove('hover')
$('drop').ondrop=e=>{
  $('drop').classList.remove('hover')
  if(e.dataTransfer.files.length!==1)return status('請一次匯入一份錄音。',true)
  const file=e.dataTransfer.files[0]
  action(signal=>importAudio(file,signal))
}
function download(content,type,extension){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}))
  a.download=$('title').textContent.replace(/\.[^.]+$/,'')+'-VoxDigest.'+extension
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
$('save').onclick=()=>download(JSON.stringify({duration,rows,raw:original,review,result},null,2),'application/json','json')
$('exportText').onclick=()=>{
  const lines=[$('title').textContent,info,'']
  function writeNotes(title,items){
    if(!items?.length)return
    lines.push(title)
    for(const item of items){
      const id=item.sources[0],t=rows[id-1].start
      lines.push('['+(t==null?'#'+id:stamp(t))+'] '+[item.kind,item.text,item.owner,item.due].filter(Boolean).join(' · '))
    }
    lines.push('')
  }
  writeNotes(result?.sectional?'分段重點（跨段更正請核對）':'會議重點',result?.items)
  writeNotes('合併前筆記（可能包含後來更正的內容）',result?.details)
  lines.push('逐字稿')
  for(const r of rows)lines.push((r.start==null?'':'['+stamp(r.start)+' – '+stamp(r.end)+'] ')+label(r.speaker)+'　'+r.text)
  download('\ufeff'+lines.join('\r\n'),'text/plain;charset=utf-8','txt')
}
for(let i=0;i<123;i++){
  const bar=document.createElementNS('http://www.w3.org/2000/svg','rect')
  const x=Math.abs(i-61),h=3+Math.sin(x*.14)**2*(1-x/64)*(.35+.65*Math.sin(i*17)**2)*100
  for(const [attr,value] of Object.entries({x:i*6+2,y:52-h/2,width:3,height:h,rx:1.5,opacity:1-x/70}))bar.setAttribute(attr,value)
  $('signal').append(bar)
}
modelRequest=connect()
