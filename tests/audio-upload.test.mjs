import assert from 'node:assert/strict'
import {access, readFile, writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'
import {after, before, beforeEach, describe, test} from 'node:test'
import {sample} from '../app/core.mjs'
import {listen, within} from './helpers.mjs'
import {app} from '../app/server.mjs'
import {transcribeUpload} from '../app/audio.mjs'

describe('/transcribe upload', () => {
  let ctx, server, origin
  const upload = (body = 'hello', from = origin, type = 'application/octet-stream', signal) =>
    fetch(origin + '/transcribe', {method: 'POST', headers: {origin: from, 'content-type': type}, body, signal})

  before(async () => {
    server = app(18458, undefined, {transcribe: (req, progress, signal) =>
      transcribeUpload(req, progress, signal, async (input, output, stage, abort) => {
        ctx.uploaded = dirname(input)
        assert.equal(await readFile(input, 'utf8'), 'hello')
        stage('decode')
        if (ctx.fail) {
          await writeFile(output, '{"rows":', {flag: 'wx'})
          throw Error(ctx.fail)
        }
        if (ctx.block) {
          ctx.processing.resolve()
          if (!abort.aborted) await new Promise(resolve => abort.addEventListener('abort', resolve, {once: true}))
          abort.throwIfAborted()
        }
        stage('transcribe')
        stage('speakers')
        await writeFile(output, JSON.stringify({rows: sample, raw: []}), {flag: 'wx'})
      }).finally(() => {if (signal.aborted) ctx.cancelled.resolve()})})
    origin = 'http://127.0.0.1:' + await listen(server)
  })

  beforeEach(() => {
    ctx = {uploaded: undefined, block: false, fail: '', processing: Promise.withResolvers(), cancelled: Promise.withResolvers()}
  })

  after(() => {
    server?.closeAllConnections()
    server?.close()
  })

  test('rejects an upload from a foreign origin', async () => {
    assert.equal((await upload('hello', 'https://example.org')).status, 403)
  })

  test('rejects an upload with a non-binary content type', async () => {
    assert.equal((await upload('hello', origin, 'text/plain')).status, 403)
  })

  test('rejects an empty upload', async () => {
    assert.equal((await upload('')).status, 400)
  })

  test('serves the workspace page with a restrictive style policy', async () => {
    const home = await fetch(origin)
    assert.match(home.headers.get('content-security-policy'), /style-src 'self'/)
    assert.match(await home.text(), /選擇音檔/)
  })

  test('serves workspace.css as text/css', async () => {
    assert.match((await fetch(origin + '/workspace.css')).headers.get('content-type'), /text\/css/)
  })

  test('streams stage progress and the result as ndjson, then removes the temp dir', async () => {
    const response = await upload()
    assert.match(response.headers.get('content-type'), /ndjson/)
    const lines = (await response.text()).trim().split('\n').map(JSON.parse)
    assert.deepEqual(lines, [{stage: 'decode'}, {stage: 'transcribe'}, {stage: 'speakers'}, {doc: {rows: sample, raw: []}}])
    await assert.rejects(access(ctx.uploaded), {code: 'ENOENT'})
  })

  test('a second upload during processing gets 409; cancelling the first cleans its temp dir and the next upload succeeds', async () => {
    ctx.block = true
    const stop = new AbortController()
    const pending = await upload('hello', origin, 'application/octet-stream', stop.signal)
    assert.equal(pending.status, 200)
    await within(ctx.processing.promise, 5000, 'processing')
    assert.equal((await upload()).status, 409)
    stop.abort()
    await within(assert.rejects(pending.text(), {name: 'AbortError'}), 5000, 'abort')
    await within(ctx.cancelled.promise, 5000, 'cancelled')
    ctx.block = false
    const abortedDir = ctx.uploaded
    const retry = await upload()
    assert.equal(retry.status, 200)
    await retry.text()
    await assert.rejects(access(abortedDir), {code: 'ENOENT'})
  })

  test('a failing transcriber ends the stream with an error line, removes the temp dir and the next upload succeeds', async () => {
    ctx.fail = '語音轉錄失敗，請確認本機 Cohere 模型與音訊內容。'
    const response = await upload()
    assert.equal(response.status, 200)
    const lines = (await response.text()).trim().split('\n').map(JSON.parse)
    assert.deepEqual(lines, [{stage: 'decode'}, {error: ctx.fail}])
    const failedDir = ctx.uploaded
    assert.ok(failedDir)
    await assert.rejects(access(failedDir), {code: 'ENOENT'})
    ctx.fail = ''
    const retry = await upload()
    assert.equal(retry.status, 200)
    assert.deepEqual((await retry.text()).trim().split('\n').map(JSON.parse).at(-1), {doc: {rows: sample, raw: []}})
  })
})
