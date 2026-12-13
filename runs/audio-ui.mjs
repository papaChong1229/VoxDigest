import {createRequire} from 'node:module'
import {readFileSync,readdirSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const {firefox}=createRequire(import.meta.url)(process.env.APPDATA+'/npm/node_modules/playwright')
const browser=await firefox.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/firefox-1532/firefox/firefox.exe'})
const root='data/gui-check/'
const prefix=process.argv[2]
const name=readdirSync(root).find(f=>f.startsWith(prefix)&&f.endsWith('.mp3'))
const base='http://127.0.0.1:8765'
const path=root+prefix+'-'+process.argv[3]
try{
  const page=await browser.newPage({viewport:{width:1280,height:840}})
  const posts=[]
  page.on('pageerror',e=>console.log('UI error',e.message))
  page.on('request',r=>{if(r.method()==='POST'){posts.push(r.url());console.log('POST',r.url())}})
  await page.goto(base)
  await page.waitForSelector('#light.ready')
  await page.screenshot({path:'output/playwright/import.png'})
  assert(name)
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.click('#choose')])
  await chooser.setFiles(root+name)
  await page.locator('#cancel').waitFor({state:'visible'})
  let phase=''
  const timer=setInterval(async()=>{
    const s=await page.textContent('#status').catch(()=>'')
    if(s.split('…')[0]!==phase){console.log(s);phase=s.split('…')[0]}
  },3000)
  try{
    await page.waitForSelector('#cancel',{state:'hidden',timeout:1800000})
  }finally{clearInterval(timer)}
  console.log(await page.textContent('#status'))
  if(await page.isVisible('#save')){
    const [d]=await Promise.all([page.waitForEvent('download'),page.click('#save')])
    assert(!existsSync(path+'.json'))
    await d.saveAs(path+'.json')
    const saved=JSON.parse(readFileSync(path+'.json'))
    console.log('Downloaded',saved.rows.length,'rows',saved.raw.length,'raw blocks',new Set(saved.rows.map(x=>x.speaker)).size,'labels',saved.result?.items.length,'notes')
    assert(saved.rows.every(r=>Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.speaker))
    assert(saved.result.items.every(i=>i.sources.every(id=>saved.rows[id-1])))
    assert.deepEqual(posts,[base+'/transcribe',base+'/summary'])
    await page.locator('#notes button').first().click()
    await page.waitForFunction(()=>!document.querySelector('audio').paused)
    assert.equal(saved.result.items[0].sources[0]-1,Number(await page.locator('#rows .on').getAttribute('data-row')))
    await page.fill('#search','zzz__no_hits__')
    assert(await page.isVisible('#none'))
    await page.locator('#notes button').first().click()
    assert(!await page.isVisible('#none'))
    for(const width of [1280,390]){
      await page.setViewportSize({width,height:840})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
    console.log('PASS audio to automatic notes, search, playback, download, layout')
  }else throw Error('No transcript')
}finally{await browser.close()}
