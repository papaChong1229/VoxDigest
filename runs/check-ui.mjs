import {createRequire} from 'node:module'
import {readFileSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
const {firefox}=createRequire(import.meta.url)(process.env.APPDATA+'/npm/node_modules/playwright')
const base='http://127.0.0.1:8765'
let browser
try{
  browser=await firefox.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/firefox-1532/firefox/firefox.exe'})
  const page=await browser.newPage({viewport:{width:1280,height:820}})
  const requests=[]
  page.on('request',r=>{if(r.url().startsWith('http'))requests.push(r)})
  page.on('pageerror',e=>console.error(e))
  await page.goto(base)
  await page.locator('#rows article').first().waitFor()
  const original=JSON.parse(readFileSync('runs/mixed-verified.json'))
  await page.setInputFiles('#file','runs/mixed-verified.json')
  await page.locator('#original summary').click()
  assert.equal(await page.locator('#blocks p').first().textContent(),original.raw[0].transcripts.join(''))
  await page.setInputFiles('#audio','runs/mixed.wav')
  assert(!requests.some(r=>r.method()==='POST'))
  await page.click('#connect')
  await page.waitForSelector('#models option',{state:'attached'})
  await page.click('#go')
  await page.waitForFunction(()=>!document.querySelector('#go').disabled,null,{timeout:305000})
  console.log(await page.textContent('#status'))
  const post=requests.find(r=>r.method()==='POST')
  assert.deepEqual(Object.keys(post.postDataJSON()).sort(),['model','rows'])
  assert(requests.every(r=>r.url().startsWith(base+'/')))
  await page.locator('#notes button').last().click({timeout:4000})
  const clicked=await page.locator('#rows .on button').textContent()
  assert.equal(clicked,await page.locator('#notes button').last().textContent())
  await page.waitForFunction(()=>!document.querySelector('audio').paused)
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')])
  const saved=JSON.parse(readFileSync(await download.path()))
  assert.deepEqual(saved.raw,original.raw)
  assert.deepEqual(saved.rows,original.rows)
  assert.equal(saved.result.items.at(-1).sources.at(-1)-1,await page.locator('#rows .on').evaluate(el=>[...el.parentNode.children].indexOf(el)))
  mkdirSync('output/playwright',{recursive:true})
  await page.evaluate(()=>scrollTo(0,0))
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:820})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:'output/playwright/check-'+width+'.png'})
  }
  await page.setInputFiles('#file',{name:'reset.txt',mimeType:'text/plain',buffer:Buffer.from('Next')})
  await page.locator('#original').waitFor({state:'hidden'})
  assert.equal(await page.textContent('#blocks'),'')
  assert(await page.locator('#save').isHidden())
  console.log('PASS UI import, explicit local submit, raw, links, audio, export, reset, layout')
}finally{await browser?.close()}
