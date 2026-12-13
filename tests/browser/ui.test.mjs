import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {after, before, describe, test} from 'node:test'
import {
  allRequests, clock, closeAll, launch, meetingFile, modelName, notes, notesDone, openSession, raw, rows,
  speakerLabel, startStack, upload
} from './stack.mjs'

// Each scenario owns its fake model, app server, temp dir and browser context, so scenarios run side by side
// on one shared Firefox. Every scenario also checks that its page only talked to its own 127.0.0.1 app.
const parallel = Number(process.env.BROWSER_TESTS_PARALLEL) || 4
let browser

function scenario(name, fn, {options = {}, stack: stackOptions, viewport} = {}) {
  test(name, options, async () => {
    const stack = await startStack(stackOptions)
    let session
    try {
      session = await openSession(browser, stack, viewport)
      await fn({stack, session, page: session.page})
      assert.deepEqual(session.errors, [], 'uncaught errors in the page')
      for (const {url} of session.requests) {
        assert.ok(url.startsWith(stack.origin + '/') || url.startsWith('blob:' + stack.origin + '/'), 'non-local request ' + url)
      }
    } finally {
      await session?.close()
      await stack.close()
    }
  })
}

const rowBoxes = page => page.locator('#rows article')
const noteBox = (page, item) => page.locator('#notes article').filter({hasText: item.text})
const transcribePosts = session => session.requests.filter(r => r.method === 'POST' && r.url.endsWith('/transcribe')).length

async function saveDownload(page, button, stack) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)])
  const path = join(stack.dir, file.suggestedFilename())
  await file.saveAs(path)
  return {path, name: file.suggestedFilename(), text: await readFile(path, 'utf8')}
}

async function importFile(page, path) {
  const chooser = page.waitForEvent('filechooser')
  await page.click('#load')
  await (await chooser).setFiles(path)
}

async function assertTranscript(page) {
  assert.equal(await rowBoxes(page).count(), rows.length)
  for (const [i, row] of rows.entries()) {
    const box = rowBoxes(page).nth(i)
    assert.ok(await box.isVisible(), 'row ' + (i + 1) + ' is visible')
    const shown = await box.innerText()
    for (const part of [speakerLabel[row.speaker], row.text, clock(row.start), '至 ' + clock(row.end)]) {
      assert.ok(shown.includes(part), 'row ' + (i + 1) + ' shows ' + part + ', got ' + shown)
    }
  }
}

async function assertNotes(page) {
  for (const item of notes) assert.ok(await noteBox(page, item).isVisible(), 'note visible: ' + item.text)
}

describe('browser UI (Firefox) against the real server with a fake transcriber and model', {concurrency: parallel}, () => {
  before(async () => {
    browser = await launch()
  })

  after(async () => {
    await browser?.close()
    await closeAll()
  })

  scenario('upload through the file chooser shows the transcript and writes the meeting notes without clicking 整理重點', async ({stack, session, page}) => {
    await upload(page)
    await assertTranscript(page)
    await assertNotes(page)
    assert.match(await page.locator('#status').innerText(), /已完成 3 項重點/)
    assert.ok(await page.locator('#save').isVisible(), 'download button is visible')
    assert.equal(await page.locator('#save').innerText(), '下載完整紀錄')
    assert.equal(await page.locator('#go').innerText(), '重新整理重點')
    assert.equal(stack.model.requests.length, 1, 'exactly one summary request, made by the upload itself')
    assert.equal(stack.model.requests[0].model, modelName)
    assert.deepEqual(stack.uploads, [meetingFile.buffer], 'the server received the chosen file bytes')
    assert.equal(transcribePosts(session), 1)
  })

  scenario('clicking a source time under a note highlights that transcript row and moves the player there', async ({page}) => {
    await upload(page)
    const todo = notes[1]
    await noteBox(page, todo).getByTitle('前往第 2 段').click()
    assert.equal(await page.locator('#rows .on').count(), 1)
    assert.equal(await page.locator('#rows .on').innerText(), rows[1].text)
    await page.waitForFunction(t => document.getElementById('player').currentTime >= t - 0.5, rows[1].start)
    await noteBox(page, todo).getByTitle('前往第 4 段').click()
    assert.equal(await page.locator('#rows .on').count(), 1, 'the highlight moves instead of piling up')
    assert.equal(await page.locator('#rows .on').innerText(), rows[3].text)
    await page.waitForFunction(t => document.getElementById('player').currentTime >= t - 0.5, rows[3].start)
  })

  scenario('下載紀錄 saves a .json whose rows equal the transcript and whose notes are the model items', async ({stack, page}) => {
    await upload(page)
    const saved = await saveDownload(page, '#save', stack)
    assert.equal(saved.name, 'meeting-VoxDigest.json')
    const doc = JSON.parse(saved.text)
    assert.deepEqual(doc.rows, rows)
    assert.deepEqual(doc.raw, raw)
    assert.deepEqual(doc.result.items, notes)
  })

  scenario('re-importing the downloaded .json restores rows and notes without any transcription or model call', async ({stack, session, page}) => {
    await upload(page)
    const saved = await saveDownload(page, '#save', stack)
    assert.equal(stack.model.requests.length, 1)
    assert.equal(stack.uploads.length, 1)
    const posts = transcribePosts(session)

    const fresh = await session.context.newPage()
    fresh.on('pageerror', e => session.errors.push(String(e)))
    await fresh.goto(stack.origin)
    await importFile(fresh, saved.path)
    await fresh.locator('#status').filter({hasText: '已載入完整紀錄'}).waitFor()
    await assertTranscript(fresh)
    await assertNotes(fresh)
    assert.equal(await fresh.locator('#title').innerText(), 'meeting-VoxDigest.json')
    assert.equal(transcribePosts(session), posts, 'no /transcribe request during the import')
    assert.equal(stack.uploads.length, 1, 'the server transcribed nothing during the import')
    assert.equal(stack.model.requests.length, 1, 'the model was not called during the import')
  })

  scenario('匯出文字檔 downloads a .txt that imports as one 未標記 row per non-empty line and clears the notes', async ({stack, page}) => {
    await upload(page)
    const saved = await saveDownload(page, '#exportText', stack)
    assert.equal(saved.name, 'meeting-VoxDigest.txt')
    for (const item of notes) assert.ok(saved.text.includes(item.text), 'export lists the note: ' + item.text)
    for (const row of rows) assert.ok(saved.text.includes(row.text), 'export lists the row: ' + row.text)
    const lines = saved.text.split(/\r?\n/).map(s => s.replace(/^﻿/, '')).filter(s => s.trim())

    // #load lives in the empty-state section, which is hidden once a transcript is open, so the already
    // loaded page can only be fed through the hidden #file input (the path 匯入已有逐字稿 uses on a fresh page).
    assert.equal(await page.locator('#load').isVisible(), false)
    await page.setInputFiles('#file', saved.path)
    await page.locator('#notes').filter({hasText: '按「整理重點」產生附來源的會議筆記。'}).waitFor()
    const boxes = rowBoxes(page)
    assert.equal(await boxes.count(), lines.length)
    for (const [i, line] of lines.entries()) {
      const shown = await boxes.nth(i).innerText()
      assert.ok(shown.includes('未標記'), 'row ' + (i + 1) + ' is 未標記: ' + shown)
      assert.ok(shown.includes(line), 'row ' + (i + 1) + ' shows its line: ' + line)
    }
    assert.equal(await page.locator('#notes article').count(), 0, 'the previous notes are gone')
    assert.equal(await page.locator('#go').innerText(), '整理重點')
    assert.equal(await page.locator('#save').innerText(), '下載逐字稿')
  })

  scenario('a failing model keeps the transcript, shows the error and 整理重點, and succeeds after the model recovers', async ({stack, page}) => {
    stack.model.mode = 'error'
    const chooser = page.waitForEvent('filechooser')
    await page.click('#choose')
    await (await chooser).setFiles(meetingFile)
    await page.locator('#status').filter({hasText: '逐字稿已保留'}).waitFor()
    assert.match(await page.locator('#status').innerText(), /推論服務 HTTP 500/)
    await assertTranscript(page)
    assert.ok(await page.locator('#go').isVisible(), '整理重點 is offered')
    assert.equal(await page.locator('#go').innerText(), '整理重點')
    assert.ok(await page.locator('#save').isVisible(), 'the transcript can still be downloaded')
    assert.match(await page.locator('#notes').innerText(), /尚未完成摘要/)
    assert.equal(await page.locator('#notes article').count(), 0)

    stack.model.mode = 'ok'
    await page.click('#go')
    await notesDone(page)
    await assertNotes(page)
    await assertTranscript(page)
    assert.equal(stack.uploads.length, 1, 'recovery did not transcribe again')
  })

  scenario('a personal dictionary entry saved from 個人詞庫 is offered under 術語核對 and corrects the transcript when applied', async ({stack, page}) => {
    await upload(page)
    await page.click('#dictionary')
    const dialog = page.locator('#lexicon')
    await dialog.getByText('已儲存 0 筆').waitFor()
    await dialog.getByLabel('辨識原詞').fill('VRAN')
    await dialog.getByLabel('正確用詞').fill('VRAM')
    await dialog.getByLabel('提示詞（選填）').fill('模型')
    await dialog.getByRole('button', {name: '儲存到詞庫'}).click()
    await dialog.getByText('已儲存 1 筆').waitFor()
    assert.ok(await dialog.getByText('VRAN → VRAM').isVisible(), 'the entry is listed in the dialog')
    const saved = JSON.parse(await readFile(stack.dictionaryPath, 'utf8'))
    assert.deepEqual(saved.entries, [{before: 'VRAN', after: 'VRAM', cues: ['模型']}])
    await dialog.getByRole('button', {name: '關閉'}).click()
    await dialog.waitFor({state: 'hidden'})

    const terms = page.locator('#terms')
    await terms.getByText(/術語核對（1 筆建議/).click()
    const suggestion = terms.getByRole('checkbox', {name: 'VRAN → VRAM'})
    await suggestion.check()
    const before = stack.model.requests.length
    await page.click('#applyTerms')
    await rowBoxes(page).nth(4).filter({hasText: 'VRAM'}).waitFor()
    assert.equal(await rowBoxes(page).nth(4).innerText().then(s => s.includes('VRAN')), false, 'VRAN is replaced')
    assert.ok((await rowBoxes(page).nth(4).innerText()).includes('VRAM 不夠的話，模型會跑不起來'))
    assert.equal(stack.model.requests.length, before + 1, 'the summary was refreshed once')
    assert.ok(stack.model.requests.at(-1).messages[1].content.includes('VRAM 不夠的話'), 'the model got the corrected text')
    assert.match(await page.locator('#status').innerText(), /已完成 3 項重點/)
    await assertNotes(page)
  })

  for (const viewport of [{width: 390, height: 844}, {width: 1280, height: 800}]) {
    scenario(`layout: results and the open 術語核對 panel do not overflow horizontally at ${viewport.width}x${viewport.height}`, async ({page}) => {
      await upload(page)
      await page.locator('#terms').getByText(/術語核對（1 筆建議/).click()
      await page.locator('#edits article').first().waitFor()
      const {scrollWidth, innerWidth} = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth
      }))
      assert.equal(innerWidth, viewport.width)
      assert.ok(scrollWidth <= viewport.width, `scrollWidth ${scrollWidth} exceeds viewport ${viewport.width}`)
    }, {viewport, stack: {dictionary: [{before: 'VRAN', after: 'VRAM', cues: ['模型']}]}})
  }
})

test('every request the pages made across the scenarios went to a local 127.0.0.1 origin', () => {
  assert.ok(allRequests.length > 20, 'requests were recorded: ' + allRequests.length)
  const foreign = allRequests.filter(url => !/^(blob:)?http:\/\/127\.0\.0\.1:\d+\//.test(url))
  assert.deepEqual(foreign, [])
})
