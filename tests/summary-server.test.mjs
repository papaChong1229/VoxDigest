import assert from 'node:assert/strict'
import {createServer, request} from 'node:http'
import {after, before, beforeEach, describe, test} from 'node:test'
import {app} from '../app/server.mjs'
import {bridge, parseSummary, sample, validate, defaultPort} from '../app/core.mjs'
import {item, listen, model, within} from './helpers.mjs'

const json = async response => JSON.parse(await response.text())

describe('summary HTTP server against a fake OpenAI-compatible model', () => {
  let responseModel, stop, calls, received, hold
  let fake, server, origin
  const post = (id = model, from = origin) => fetch(origin + '/summary', {method: 'POST',
    headers: {origin: from, 'content-type': 'application/json'}, body: JSON.stringify({rows: sample, model: id})})

  before(async () => {
    calls = 0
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

  test('rejects a foreign origin and an unknown model, and no request so far reached the model', async () => {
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
    await within(started.promise, 5000, 'cancel')
    client.abort()
    await assert.rejects(pending, {name: 'AbortError'})
    await within(closed.promise, 5000, 'cancel')
    assert.equal((await post()).status, 200)
  })

  test('a second summary during processing gets 409 without reaching the model; after the first ends the next succeeds', async () => {
    const started = Promise.withResolvers(), closed = Promise.withResolvers()
    hold = {started: started.resolve, closed: closed.resolve}
    const client = new AbortController()
    const first = fetch(origin + '/summary', {method: 'POST', signal: client.signal,
      headers: {origin, 'content-type': 'application/json'}, body: JSON.stringify({rows: sample, model})})
    await within(started.promise, 5000, 'first summary reaches the model')
    const firstDone = assert.rejects(first, {name: 'AbortError'})
    firstDone.catch(() => {})
    try {
      const before = calls
      const second = await post()
      assert.equal(second.status, 409)
      assert.equal(await json(second), '上一份摘要仍在處理')
      assert.equal(calls, before)
    } finally {client.abort()}
    await firstDone
    await within(closed.promise, 5000, 'first summary released')
    assert.deepEqual((await json(await post())).items, [item])
  })

  test('a summary whose body was still arriving when another one started gets 409 without reaching the model', async () => {
    // The second request passes the early busy check while busy is false, then the first one takes the slot.
    // Relies on server.mjs running synchronously from the request to the early check (no await before it).
    const body = JSON.stringify({rows: sample, model})
    const {port} = new URL(origin)
    const entered = new Promise(resolve => server.once('request', resolve))
    const reply = Promise.withResolvers()
    reply.promise.catch(() => {})
    const late = request({host: '127.0.0.1', port, path: '/summary', method: 'POST',
      headers: {origin, 'content-type': 'application/json'}}, res => {
      let text = ''
      res.setEncoding('utf8').on('data', s => {text += s}).on('end', () => reply.resolve({status: res.statusCode, text}))
    }).on('error', reply.reject)
    late.write(body.slice(0, 10))
    await within(entered, 5000, 'late request reaches the server')
    const started = Promise.withResolvers(), closed = Promise.withResolvers()
    hold = {started: started.resolve, closed: closed.resolve}
    const client = new AbortController()
    const first = fetch(origin + '/summary', {method: 'POST', signal: client.signal,
      headers: {origin, 'content-type': 'application/json'}, body})
    const firstDone = assert.rejects(first, {name: 'AbortError'})
    firstDone.catch(() => {})
    try {
      await within(started.promise, 5000, 'first summary reaches the model')
      const before = calls
      late.end(body.slice(10))
      const {status, text} = await within(reply.promise, 5000, 'late request answered')
      assert.equal(status, 409)
      assert.equal(JSON.parse(text), '上一份摘要仍在處理')
      assert.equal(calls, before)
    } finally {
      late.destroy()
      client.abort()
    }
    await firstDone
    await within(closed.promise, 5000, 'first summary released')
    assert.deepEqual((await json(await post())).items, [item])
  })
})

describe('bridge, parseSummary and validate checks', () => {
  test('validate rejects a row with a negative end time', () => {
    assert.throws(() => validate([{...sample[0], end: -1}]))
  })

  test('default port is 18457', () => {
    assert.equal(defaultPort, 18457)
  })

  test('bridge rejects a numeric string port', () => {
    assert.throws(() => bridge('8080'))
  })

  for (const sources of [[], [0], [1.5], [6]]) {
    test(`parseSummary rejects source list ${JSON.stringify(sources)} for 5 rows`, () => {
      assert.throws(() => parseSummary(JSON.stringify([{...item, sources}]), 5))
    })
  }
})
