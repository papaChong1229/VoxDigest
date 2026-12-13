import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {firefox}=createRequire(import.meta.url)(process.env.APPDATA+'/npm/node_modules/playwright')
const browser=await firefox.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/firefox-1532/firefox/firefox.exe'})
try{
  const root='data/gui-check/'
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const load=async name=>{
    await page.goto('http://127.0.0.1:8765')
    await page.setInputFiles('#file',root+name+'-terms.json')
    await page.click('#termCount')
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  await load('20261211')
  assert.equal(await page.locator('#edits input').count(),11)
  await load('20261113')
  const doc=JSON.parse(readFileSync(root+'20261113-terms.json'))
  const id=doc.review[0].row
  const save=async()=>{
    const [d]=await Promise.all([page.waitForEvent('download'),page.click('#save')])
    return JSON.parse(readFileSync(await d.path()))
  }
  const submit=async()=>{
    await page.click('#applyTerms')
    await page.waitForSelector('#cancel',{state:'hidden',timeout:140000})
  }
  await page.check('#edits input')
  await page.route('**/summary',r=>r.fulfill({status:400,json:'測試失敗'}),{times:1})
  await submit()
  assert.deepEqual((await save()).rows,doc.rows)
  assert.deepEqual((await save()).result,doc.result)
  await submit()
  const revised=await save()
  assert.deepEqual(revised.raw,doc.raw)
  const expected=structuredClone(doc.rows)
  expected[id].text=expected[id].text.replace('前段','前端')
  assert.deepEqual(revised.rows,expected)
  assert(revised.review[0].edits[0].accepted)
  assert(revised.result.items.every(x=>x.sources.every(i=>revised.rows[i-1])))
  await page.reload()
  await page.setInputFiles('#file',{name:'roundtrip.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(revised))})
  await page.click('#termCount')
  assert(await page.isChecked('#edits input'))
  await page.uncheck('#edits input')
  await page.route('**/summary',r=>{
    assert.equal(r.request().postDataJSON().rows[id].text,doc.rows[id].text)
    return r.fulfill({json:doc.result})
  })
  await submit()
  assert.deepEqual((await save()).rows,doc.rows)
  assert.deepEqual(errors,[])
  console.log('PASS narrow viewport, rollback, local Qwen re-summary, raw, timestamps, JSON reload and undo')
}finally{await browser.close()}
