import {createRequire} from 'node:module'
import {readFileSync,readdirSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const {firefox}=createRequire(import.meta.url)(process.env.APPDATA+'/npm/node_modules/playwright')
const browser=await firefox.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/firefox-1532/firefox/firefox.exe'})
try{
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const issues=[]
  page.on('pageerror',error=>issues.push(error.message))
  page.on('request',r=>{if(r.method()==='POST')issues.push(r.url())})
  const root='data/gui-check/'
  const base=root+process.argv[2]
  const doc=JSON.parse(readFileSync(base+'.json'))
  await page.goto('http://127.0.0.1:8765')
  await page.setInputFiles('#file',base+'.json')
  await page.waitForSelector('#notes button')
  const items=doc.result.items.concat(doc.result.details??[])
  assert(items.every(x=>x.sources.every(id=>doc.rows[id-1])))
  assert.equal(await page.locator('#notes article').count(),items.length)
  assert.equal(await page.locator('#rows [data-row]').count(),doc.rows.length)
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  if(doc.result.details){
    await page.click('#notes > details > summary')
    const details=page.locator('#notes > details article')
    await details.last().locator('button').first().click()
    assert.equal(Number(await page.locator('#rows .on').getAttribute('data-row')),Math.max(...doc.result.details.map(i=>i.sources[0]))-1)
    console.log('details',doc.result.details.length,'last source',Math.max(...doc.result.details.flatMap(i=>i.sources)))
    for(const word of ['打光','光照','影子','多角色','多角度','三視圖'])console.log(word,doc.result.details.filter(i=>i.text.includes(word)).length)
  }
  const mp3=readdirSync(root).find(f=>f.startsWith(process.argv[2].slice(0,8))&&f.endsWith('.mp3'))
  await page.setInputFiles('#attach',root+mp3)
  if(base.endsWith('20261211-aligned')){
    await page.click('#termCount')
    assert.equal(await page.locator('#variants article').count(),3)
    const refs=page.locator('#variants .refs').filter({hasText:'VRAM'})
    await refs.locator('button').first().click()
    await page.waitForFunction(()=>!document.querySelector('audio').paused)
    const row=Number(await page.locator('#rows .on').getAttribute('data-row'))
    assert(doc.rows[row].text.includes('VRAM'))
    assert(Math.abs(await page.locator('audio').evaluate(el=>el.currentTime)-doc.rows[row].start)<2)
    console.log('PASS variant groups and precise term playback')
  }
  await page.locator('#notes button').first().click()
  await page.waitForFunction(()=>!document.querySelector('audio').paused)
  const [d]=await Promise.all([page.waitForEvent('download'),page.click('#exportText')])
  const text=readFileSync(await d.path(),'utf8')
  assert(items.every(i=>text.includes(i.text)))
  assert(doc.rows.every(r=>text.includes(r.text)))
  assert(!existsSync(base+'.txt'))
  await d.saveAs(base+'.txt')
  assert.deepEqual(issues,[])
  console.log('PASS restore, playback, mobile, notes, timestamps, text export')
}finally{await browser.close()}
