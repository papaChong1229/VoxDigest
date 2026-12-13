import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
const {firefox}=createRequire(import.meta.url)(process.env.APPDATA+'/npm/node_modules/playwright')
const browser=await firefox.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/firefox-1532/firefox/firefox.exe'})
const base='http://127.0.0.1:8765'
const doc=JSON.parse(readFileSync('runs/mixed-verified.json'))
const lines=[{stage:'decode'},{stage:'transcribe',block:1,total:2},{stage:'speakers'},{doc}]
try{
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base)
  await page.waitForSelector('#light.ready')
  await page.screenshot({path:'output/playwright/import-mobile.png',fullPage:true})
  let attempts=0,uploads=0
  await page.route('**/transcribe',async route=>{
    uploads++
    if(uploads===1)return route.fulfill({status:400,json:'無法讀取測試檔案'})
    return route.fulfill({contentType:'application/x-ndjson',body:lines.map(x=>JSON.stringify(x)+'\n').join('')})
  })
  await page.route('**/summary',route=>{
    attempts++
    if(attempts===1)return route.fulfill({status:400,json:'模擬摘要服務中斷'})
    return route.fulfill({json:{model:'fixture',ms:50,items:[{kind:'重點',text:'中英夾雜語音測試',owner:null,due:null,sources:[1,3]}]}})
  })
  await page.setInputFiles('#audio','runs/mixed.wav')
  await page.click('#retry')
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('逐字稿已保留'))
  assert(await page.isVisible('#save'))
  await page.click('#go')
  await page.waitForSelector('#notes button')
  assert.equal(attempts,2)
  assert.equal(uploads,2)
  assert.equal(await page.locator('#rows [data-row]').count(),doc.rows.length)
  assert.equal(await page.locator('#rows p').allTextContents().then(a=>a.join('')),doc.rows.map(r=>r.text).join(''))
  assert(await page.locator('#rows article').count()<doc.rows.length)
  await page.check('#separate')
  assert.equal(await page.locator('#rows article').count(),doc.rows.length)
  await page.uncheck('#separate')
  await page.selectOption('#speakers','未辨識')
  assert.equal(await page.locator('#rows article:visible').count(),doc.rows.filter(r=>r.speaker==='未辨識').length)
  await page.selectOption('#speakers','')
  await page.locator('#notes button').last().click()
  assert.equal(await page.locator('#rows .on').getAttribute('data-row'),'2')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:'output/playwright/results-mobile.png',fullPage:true})
  await page.setViewportSize({width:1280,height:840})
  await page.screenshot({path:'output/playwright/results.png'})
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')])
  const buffer=readFileSync(await download.path())
  await page.reload()
  await page.setInputFiles('#file',{name:'saved.json',mimeType:'application/json',buffer})
  await page.waitForSelector('#notes button')
  assert.equal(await page.textContent('#notes article p'),'中英夾雜語音測試')
  assert.equal(attempts,2)
  const broken=JSON.parse(buffer)
  broken.result.items[0].sources=[0]
  await page.setInputFiles('#file',{name:'broken.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(broken))})
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('引用編號'))
  assert.equal(await page.textContent('#notes article p'),'中英夾雜語音測試')
  await page.reload()
  await page.setInputFiles('#file','runs/mixed-verified.json')
  await page.click('#original summary')
  assert.equal(await page.locator('#blocks p').first().textContent(),doc.raw[0].transcripts.join(''))
  await page.setInputFiles('#attach','runs/mixed.wav')
  assert.equal(uploads,2)
  assert.equal(attempts,2)
  assert.deepEqual(errors,[])
  console.log('PASS mobile layout, upload retry, summary failure preserves transcript, summary-only retry, raw and attachment')
}finally{await browser.close()}
