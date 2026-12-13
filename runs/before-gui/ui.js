const $=id=>document.getElementById(id)
let rows=[],result,audioURL,original
const statusLine=msg=>$('status').textContent=msg
const add=(box,tag,value)=>{
  const el=document.createElement(tag)
  el.textContent=value
  box.append(el)
  return el
}
async function api(url,data){
  const res=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  const json=await res.json()
  if(!res.ok) throw Error(json)
  return json
}
function jump(i){
  const line=$('rows').children[i]
  for(const el of $('rows').children)el.classList.toggle('on',el===line)
  line.scrollIntoView({block:'center'})
  if(audioURL&&rows[i].start!=null){
    $('player').currentTime=rows[i].start
    $('player').play().catch(()=>statusLine('無法播放，請確認錄音格式'))
  }
}
function link(box,i){
  const t=rows[i].start
  const stamp=t==null?'#'+(i+1):Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
  add(box,'button',stamp).onclick=()=>jump(i)
}
function show(data,raw){
  if(!Array.isArray(data)||!data.length||data.some((r,i)=>typeof r?.text!=='string'||!r.text.trim()||
     typeof r.speaker!=='string'||!r.speaker.trim()||!(r.start==null&&r.end==null||
     Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.start>=0&&r.end>=r.start&&(!i||r.start>=data[i-1].start))))throw Error('請檢查逐字稿格式')
  if(raw!=null&&(!Array.isArray(raw)||raw.some(block=>!Number.isFinite(block?.offset)||
    block.offset<0||!Array.isArray(block.transcripts)||block.transcripts.some(s=>typeof s!=='string'))))
    throw Error('請檢查辨識原文格式')
  rows=data
  original=raw
  $('original').hidden=!original?.length
  $('original').open=false
  $('blocks').replaceChildren()
  for(const block of original??[]){
    add($('blocks'),'b',block.offset+' 秒起')
    add($('blocks'),'p',block.transcripts.join(''))
  }
  $('rows').replaceChildren()
  $('notes').textContent='產生摘要後，可點選來源核對原文。'
  $('save').hidden=true
  result=null
  for(const [i,r] of rows.entries()){
    const box=add($('rows'),'article','')
    link(box,i)
    add(box,'b',r.speaker)
    add(box,'p',r.text)
  }
}
async function action(fn){
  const controls=['connect','load','models','go','file'].map($)
  controls.forEach(el=>el.disabled=true)
  try{await fn()}catch(e){statusLine(e.message)}finally{controls.forEach(el=>el.disabled=false)}
}
$('connect').onclick=()=>action(async()=>{
  $('models').replaceChildren()
  for(const m of await api('/models'))add($('models'),'option',m)
  statusLine('已連線，請核對模型名稱')
})
$('go').onclick=()=>action(async()=>{
  const model=$('models').value
  if(!model)throw Error('請先連線模型')
  result=null
  $('save').hidden=true
  $('notes').textContent='尚未取得本次摘要'
  statusLine('正在整理，請稍候…')
  result=await api('/summary',{rows:rows.map(r=>({...r,start:r.start??0,end:r.end??0})),model})
  $('notes').replaceChildren()
  for(const item of result.items){
    const box=add($('notes'),'article','')
    add(box,'b',item.kind)
    add(box,'p',item.text)
    if(item.kind==='待辦')add(box,'p',(item.owner??'未指派')+' · '+(item.due??'未指定期限'))
    for(const id of item.sources)link(box,id-1)
  }
  $('save').hidden=false
  statusLine(result.model+' · '+(result.ms/1000).toFixed(1)+' 秒，請核對來源')
})
$('load').onclick=()=>$('file').click()
$('file').onchange=()=>action(async()=>{
  const f=$('file').files[0]
  if(!f)return
  $('file').value=''
  const raw=await f.text()
  const doc=/\.txt$/i.test(f.name)?raw.split(/\r?\n/).filter(s=>s.trim()).map(text=>({speaker:'未標記',text})):JSON.parse(raw)
  show(doc.rows??doc,doc.raw)
  $('title').textContent=f.name
  $('player').removeAttribute('src')
  $('player').load()
  if(audioURL)URL.revokeObjectURL(audioURL)
  audioURL=null
  statusLine(rows.length+' 段，請確認逐字稿')
})
$('sound').onclick=()=>$('audio').click()
$('audio').onchange=()=>{
  const f=$('audio').files[0]
  if(!f)return
  if(audioURL)URL.revokeObjectURL(audioURL)
  $('player').src=audioURL=URL.createObjectURL(f)
  $('audio').value=''
}
$('save').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify({rows,raw:original,result},null,2)],{type:'application/json'}))
  a.download='voxdigest.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
await action(async()=>show(await api('/sample')))
