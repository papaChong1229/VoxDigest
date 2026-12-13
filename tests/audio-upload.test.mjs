import assert from 'node:assert/strict'
import {access, readFile, writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'
import {after, before, beforeEach, describe, test} from 'node:test'
import {sample} from '../core.mjs'
import {app} from '../server.mjs'
import {transcribeUpload} from '../audio.mjs'

const listen = s => new Promise((ok, no) => s.once('error', no).listen(0, '127.0.0.1', () => ok(s.address().port)))

describe('/transcribe upload', () => {
  let ctx, server, origin
  const upload = (body = 'hello', from = origin, type = 'application/octet-stream', signal) =>
    fetch(origin + '/transcribe', {method: 'POST', headers: {origin: from, 'content-type': type}, body, signal})
  const deadline = () => new Promise((_, reject) => setTimeout(() => reject(Error('cancel timeout')), 5000).unref())

  before(async () => {
    server = app(18458, undefined, {transcribe: (req, progress, signal) =>
      transcribeUpload(req, progress, signal, async (input, output, stage, abort) => {
        ctx.uploaded = dirname(input)
        assert.equal(await readFile(input, 'utf8'), 'hello')
        stage('decode')
        if (ctx.block) {
          ctx.processing.resolve()
          await new Promise(resolve => abort.addEventListener('abort', resolve, {once: true}))
          abort.throwIfAborted()
        }
        stage('transcribe')
        stage('speakers')
        await writeFile(output, JSON.stringify({rows: sample, raw: []}), {flag: 'wx'})
      }).finally(() => {if (signal.aborted) ctx.cancelled.resolve()})})
    origin = 'http://127.0.0.1:' + await listen(server)
  })

  beforeEach(() => {
    ctx = {uploaded: undefined, block: false, processing: Promise.withResolvers(), cancelled: Promise.withResolvers()}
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

  test('rejects a second upload with 409 while one is processing', async () => {
    ctx.block = true
    const stop = new AbortController()
    const pending = await upload('hello', origin, 'application/octet-stream', stop.signal)
    await ctx.processing.promise
    assert.equal((await upload()).status, 409)
    stop.abort()
    await assert.rejects(pending.text(), {name: 'AbortError'})
    await Promise.race([ctx.cancelled.promise, deadline()])
  })

  test('cancelling an upload removes its temp dir and lets the next upload succeed', async () => {
    ctx.block = true
    const stop = new AbortController()
    const pending = await upload('hello', origin, 'application/octet-stream', stop.signal)
    await ctx.processing.promise
    stop.abort()
    await assert.rejects(pending.text(), {name: 'AbortError'})
    await Promise.race([ctx.cancelled.promise, deadline()])
    ctx.block = false
    const abortedDir = ctx.uploaded
    const retry = await upload()
    assert.equal(retry.status, 200)
    await retry.text()
    await assert.rejects(access(abortedDir), {code: 'ENOENT'})
  })
})
