import assert from 'node:assert/strict'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {after, before, describe, test} from 'node:test'
import {app} from '../app/server.mjs'
import {listen} from './helpers.mjs'

const personal = {before: 'V.R+', after: 'VRAM', cues: ['模型']}
const read = {action: 'read'}

// One dictionary file goes through the whole lifecycle in a single test, so every step
// sees the state the earlier steps left behind.
describe('/dictionary lifecycle on one file', () => {
  let dir, dictionaryPath, wordServer
  const servers = []

  async function startWords() {
    wordServer = app(18458, undefined, {dictionaryPath})
    servers.push(wordServer)
    const origin = 'http://127.0.0.1:' + await listen(wordServer)
    return (body, from = origin) => fetch(origin + '/dictionary', {method: 'POST',
      headers: {origin: from, 'content-type': 'application/json'}, body: JSON.stringify(body)})
  }

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'voxdigest-dict-'))
    dictionaryPath = join(dir, 'words.json')
  })

  after(async () => {
    for (const server of servers) {
      server.closeAllConnections()
      server.close()
    }
    if (dir) await rm(dir, {recursive: true, force: true})
  })

  test('foreign origin, duplicates, concurrent saves, restart, stale revision, clear and damaged file', async () => {
    let post = await startWords()
    assert.equal((await post(read, 'https://example.org')).status, 403)

    const initial = await (await post(read)).json()
    assert.deepEqual(initial.entries, [])
    const change = {action: 'save', revision: initial.revision, entries: [{...personal, raw: 'not persisted'}]}
    assert.equal((await post({...change, entries: [personal, personal]})).status, 400)

    const attempts = await Promise.all([post(change), post(change)])
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409])

    await new Promise(resolve => wordServer.close(resolve))
    post = await startWords()
    const saved = await (await post(read)).json()
    assert.deepEqual(saved.entries, [personal])

    assert.equal((await post({...change, entries: []})).status, 409)
    assert.equal((await post({...change, revision: saved.revision, entries: []})).status, 200)
    assert.deepEqual((await (await post(read)).json()).entries, [])

    await writeFile(dictionaryPath, 'invalid')
    assert.equal((await post(change)).status, 500)
    assert.equal(await readFile(dictionaryPath, 'utf8'), 'invalid')
  })
})
