import assert from 'node:assert/strict'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {after, before, describe, test} from 'node:test'
import {app} from '../server.mjs'
import {listen} from './helpers.mjs'

const personal = {before: 'V.R+', after: 'VRAM', cues: ['模型']}
const read = {action: 'read'}

// One dictionary file goes through an ordered lifecycle; each test feeds the next.
describe('/dictionary lifecycle on one file', () => {
  let dir, dictionaryPath, wordServer, post, initial, change, saved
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
    post = await startWords()
  })

  after(async () => {
    for (const server of servers) {
      server.closeAllConnections()
      server.close()
    }
    if (dir) await rm(dir, {recursive: true, force: true})
  })

  test('rejects a read from a foreign origin', async () => {
    assert.equal((await post(read, 'https://example.org')).status, 403)
  })

  test('starts with an empty dictionary', async () => {
    initial = await (await post(read)).json()
    assert.deepEqual(initial.entries, [])
    change = {action: 'save', revision: initial.revision, entries: [{...personal, raw: 'not persisted'}]}
  })

  test('rejects a save containing duplicate entries', async () => {
    assert.equal((await post({...change, entries: [personal, personal]})).status, 400)
  })

  test('of two concurrent saves with the initial revision one succeeds and one conflicts', async () => {
    const attempts = await Promise.all([post(change), post(change)])
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409])
  })

  test('after a server restart on the same file the saved entries are still there', async () => {
    await new Promise(resolve => wordServer.close(resolve))
    post = await startWords()
    saved = await (await post(read)).json()
    assert.deepEqual(saved.entries, [personal])
  })

  test('rejects a save made with the stale initial revision', async () => {
    assert.equal((await post({...change, entries: []})).status, 409)
  })

  test('accepts a save made with the current revision', async () => {
    assert.equal((await post({...change, revision: saved.revision, entries: []})).status, 200)
  })

  test('reads back the cleared dictionary', async () => {
    assert.deepEqual((await (await post(read)).json()).entries, [])
  })

  test('a damaged dictionary file fails the save with 500 and is left untouched', async () => {
    await writeFile(dictionaryPath, 'invalid')
    assert.equal((await post(change)).status, 500)
    assert.equal(await readFile(dictionaryPath, 'utf8'), 'invalid')
  })
})
