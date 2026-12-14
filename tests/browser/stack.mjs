import {createServer} from 'node:http'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {firefox} from 'playwright'
import {app} from '../../app/server.mjs'
import {transcribeUpload} from '../../app/audio.mjs'
import {listen} from '../helpers.mjs'

export const modelName = 'fake-notes-model'

// Two speakers; row 5 carries the "VRAN" near "模型" that the dictionary scenario corrects.
export const rows = [
  {start: 0, end: 6, speaker: 'SPEAKER_00', text: '各位早安，今天先確認模型部署的進度。'},
  {start: 7, end: 14, speaker: 'SPEAKER_01', text: '我先用 ONNX Runtime 跑 FP16 的測試，下週三之前給結果。'},
  {start: 15, end: 22, speaker: 'SPEAKER_00', text: '好，TensorRT 暫時不切換，先維持現在的做法。'},
  {start: 24, end: 31, speaker: 'SPEAKER_01', text: '更正一下，期限改成下週五。'},
  {start: 33, end: 41, speaker: 'SPEAKER_00', text: 'VRAN 不夠的話，模型會跑不起來，要先確認顯卡。'},
  {start: 43, end: 50, speaker: 'SPEAKER_01', text: '還有測試資料要整理，誰負責還沒決定。'}
]
export const speakerLabel = {SPEAKER_00: '講者 1', SPEAKER_01: '講者 2'}
export const raw = [
  {offset: 0, transcripts: rows.slice(0, 3).map(r => r.text)},
  {offset: 24, transcripts: rows.slice(3).map(r => r.text)}
]
export const notes = [
  {kind: '決議', text: '暫不切換到 TensorRT，維持現行做法', owner: null, due: null, sources: [3]},
  {kind: '待辦', text: 'Amy 以 ONNX Runtime 跑 FP16 測試', owner: 'Amy', due: '下週五', sources: [2, 4]},
  {kind: '未決', text: '測試資料由誰整理尚未決定', owner: null, due: null, sources: [6]}
]
export const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')

// A real, playable 60 s mono WAV (silence), so the page's audio element behaves like it does for a recording.
function recording() {
  const rate = 8000, data = Buffer.alloc(60 * rate, 128), head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate, 28)
  head.writeUInt16LE(1, 32)
  head.writeUInt16LE(8, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}
export const meetingFile = {name: 'meeting.wav', mimeType: 'audio/wav', buffer: recording()}

export const launch = () => firefox.launch({headless: true})

// Fake model server + the real app() with an injected transcriber, all on port 0.
export async function startStack({dictionary} = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'voxdigest-browser-'))
  const servers = []
  const close = async () => {
    for (const s of servers) {
      s.closeAllConnections()
      s.close()
    }
    await rm(dir, {recursive: true, force: true})
  }
  try {
    const dictionaryPath = join(dir, 'personal-glossary.json')
    if (dictionary) await writeFile(dictionaryPath, JSON.stringify({revision: 'seed', entries: dictionary}))
    const model = {mode: 'ok', requests: []}
    const uploads = []
    const fake = createServer(async (req, res) => {
      if (req.url === '/v1/models') return res.end(JSON.stringify({data: [{id: modelName}]}))
      if (req.url !== '/v1/chat/completions') return res.writeHead(404).end()
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) body += chunk
      const request = JSON.parse(body)
      model.requests.push(request)
      if (model.mode === 'error') return res.writeHead(500).end()
      res.end(JSON.stringify({model: request.model, choices: [{finish_reason: 'stop', message: {content: JSON.stringify(notes)}}]}))
    })
    servers.push(fake)
    const server = app(await listen(fake), undefined, {
      dictionaryPath,
      transcribe: (req, progress, signal) => transcribeUpload(req, progress, signal, async (input, output, stage) => {
        uploads.push(await readFile(input))
        stage('decode')
        stage('transcribe', 1, 2)
        stage('transcribe', 2, 2)
        stage('speakers')
        await writeFile(output, JSON.stringify({rows, raw}), {flag: 'wx'})
      })
    })
    servers.push(server)
    return {dir, dictionaryPath, model, uploads, origin: 'http://127.0.0.1:' + await listen(server), close}
  } catch (error) {
    await close()
    throw error
  }
}

// One browser context (own storage) pointed at a stack; records every request, uncaught page error and CSP violation.
export async function openSession(browser, stack, viewport = {width: 1280, height: 800}) {
  const context = await browser.newContext({viewport, locale: 'zh-TW', acceptDownloads: true})
  try {
    const requests = [], errors = [], violations = []
    context.on('request', r => requests.push({method: r.method(), url: r.url()}))
    // The app's CSP blocks outside fetches before the network layer reports a request, so an attempt to
    // send data out is only visible as a securitypolicyviolation event inside the page.
    await context.exposeFunction('reportCspViolation', detail => violations.push(detail))
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', e => {
        window.reportCspViolation(`${e.violatedDirective} blocked ${e.blockedURI}`)
      }, true)
    })
    const newPage = async () => {
      const page = await context.newPage()
      page.on('pageerror', e => errors.push(String(e)))
      await page.goto(stack.origin)
      await page.locator('#connection').filter({hasText: '本機模型就緒'}).waitFor()
      return page
    }
    return {context, requests, errors, violations, newPage, page: await newPage(), close: () => context.close()}
  } catch (error) {
    await context.close()
    throw error
  }
}

export async function chooseAudio(page) {
  const chooser = page.waitForEvent('filechooser')
  await page.click('#choose')
  await (await chooser).setFiles(meetingFile)
}

export const notesDone = page =>
  page.locator('#status').filter({hasText: '已完成 ' + notes.length + ' 項重點'}).waitFor()

export async function upload(page) {
  await chooseAudio(page)
  await notesDone(page)
}
