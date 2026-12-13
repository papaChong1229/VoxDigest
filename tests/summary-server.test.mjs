import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {after, before, beforeEach, describe, test} from 'node:test'
import {app} from '../server.mjs'
import {bridge, parseSummary, sample, validate, defaultPort} from '../core.mjs'

const listen = s => new Promise((ok, no) => s.once('error', no).listen(0, '127.0.0.1', () => ok(s.address().port)))
const json = async response => JSON.parse(await response.text())
const item = {kind: '待辦', text: '測試 ONNX Runtime FP16', owner: 'Amy', due: '下週五', sources: [2, 4, 5]}
const model = 'fixture-only'

describe('summary HTTP server against a fake OpenAI-compatible model', () => {
  let responseModel, stop, calls, received, hold
  let fake, server, origin
  const post = (id = model, from = origin) => fetch(origin + '/summary', {method: 'POST',
    headers: {origin: from, 'content-type': 'application/json'}, body: JSON.stringify({rows: sample, model: id})})

  before(async () => {
    fake = createServer(async (req, res) => {
      if (req.url === '/v1/models') return res.end(JSON.stringify({data: [{id: model}]}))
      if (req.url !== '/v1/chat/completions') return res.writeHead(404).end()
      let body = ''
      req.setEncoding('utf8')
      for await (const b of req) body += b
      received = JSON.parse(body)
      calls++
      if (hold) {
        const {started, closed} = hold
        hold = null
        res.once('close', closed)
        started()
        return
      }
      res.end(JSON.stringify({model: responseModel, choices: [{finish_reason: stop, message: {content: JSON.stringify([item])}}]}))
    })
    const port = await listen(fake)
    server = app(port)
    origin = 'http://127.0.0.1:' + await listen(server)
  })

  beforeEach(() => {
    responseModel = model
    stop = 'stop'
    calls = 0
    received = undefined
    hold = null
  })

  after(() => {
    server?.closeAllConnections()
    server?.close()
    fake?.closeAllConnections()
    fake?.close()
  })

  test('serves the transcript page', async () => {
    assert.match(await (await fetch(origin)).text(), /逐字稿/)
  })

  test('serves terms.mjs as JavaScript', async () => {
    assert.match((await fetch(origin + '/terms.mjs')).headers.get('content-type'), /javascript/)
  })

  test('serves the built-in sample transcript', async () => {
    assert.deepEqual(await json(await fetch(origin + '/sample')), sample)
  })

  test('lists the models reported by the model server', async () => {
    assert.deepEqual(await json(await fetch(origin + '/models')), [model])
  })

  test('rejects a foreign origin and an unknown model without calling the model', async () => {
    assert.equal((await post(model, 'http://example.org')).status, 403)
    assert.equal((await post('wrong')).status, 400)
    assert.equal(calls, 0)
  })

  test('returns the summary items and sends transcript, model and prompt to the model', async () => {
    assert.deepEqual((await json(await post())).items, [item])
    assert.equal(JSON.parse(received.messages[1].content)[3].text, sample[3].text)
    assert.equal(received.model, model)
    assert.match(received.messages[0].content, /有人明確採納前一律列未決/)
  })

  test('rejects a response whose model is missing or different from the request', async () => {
    for (responseModel of [undefined, 'other']) assert.equal((await post()).status, 400)
  })

  test('rejects a truncated (finish_reason length) response', async () => {
    stop = 'length'
    assert.equal((await post()).status, 400)
  })

  test('cancelling a client request closes the upstream request and the server stays usable', async () => {
    const started = Promise.withResolvers(), closed = Promise.withResolvers()
    hold = {started: started.resolve, closed: closed.resolve}
    const client = new AbortController()
    const pending = fetch(origin + '/summary', {method: 'POST', signal: client.signal,
      headers: {origin, 'content-type': 'application/json'}, body: JSON.stringify({rows: sample, model})})
    const deadline = new Promise((_, reject) => setTimeout(() => reject(Error('cancel timeout')), 5000).unref())
    await Promise.race([started.promise, deadline])
    client.abort()
    await assert.rejects(pending, {name: 'AbortError'})
    await Promise.race([closed.promise, deadline])
    assert.equal((await post()).status, 200)
  })
})

describe('bridge, parseSummary and validate checks', () => {
  test('validate rejects a row with a negative end time', () => {
    assert.throws(() => validate([{...sample[0], end: -1}]))
  })

  test('default port is 18457', () => {
    assert.equal(defaultPort, 18457)
  })

  test('bridge rejects a non-numeric string port', () => {
    assert.throws(() => bridge('8080'))
  })

  for (const sources of [[], [0], [1.5], [6]]) {
    test(`parseSummary rejects source list ${JSON.stringify(sources)} for 5 rows`, () => {
      assert.throws(() => parseSummary(JSON.stringify([{...item, sources}]), 5))
    })
  }
})
