import assert from 'node:assert/strict'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {after, before, describe, test} from 'node:test'
import {app} from '../server.mjs'

const listen = s => new Promise((ok, no) => s.once('error', no).listen(0, '127.0.0.1', () => ok(s.address().port)))
const personal = {before: 'V.R+', after: 'VRAM', cues: ['模型']}
const read = {action: 'read'}

describe('/dictionary persistence', () => {
  let dir
  const servers = []

  async function start(name) {
    const dictionaryPath = join(dir, name)
    const open = async () => {
      const server = app(18458, undefined, {dictionaryPath})
      servers.push(server)
      const origin = 'http://127.0.0.1:' + await listen(server)
      const post = (body, from = origin) => fetch(origin + '/dictionary', {method: 'POST',
        headers: {origin: from, 'content-type': 'application/json'}, body: JSON.stringify(body)})
      return {post, server}
    }
    return {dictionaryPath, open, ...await open()}
  }

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'voxdigest-dict-'))
  })

  after(async () => {
    for (const server of servers) {
      server.closeAllConnections()
      server.close()
    }
    await rm(dir, {recursive: true, force: true})
  })

  test('rejects a read from a foreign origin', async () => {
    const {post} = await start('origin.json')
    assert.equal((await post(read, 'https://example.org')).status, 403)
  })

  test('starts with an empty dictionary', async () => {
    const {post} = await start('empty.json')
    const initial = await (await post(read)).json()
    assert.deepEqual(initial.entries, [])
  })

  test('rejects a save containing duplicate entries', async () => {
    const {post} = await start('duplicate.json')
    const initial = await (await post(read)).json()
    const change = {action: 'save', revision: initial.revision, entries: [{...personal, raw: 'not persisted'}]}
    assert.equal((await post({...change, entries: [personal, personal]})).status, 400)
  })

  test('of two concurrent saves with the same revision one succeeds and one conflicts', async () => {
    const {post} = await start('concurrent.json')
    const initial = await (await post(read)).json()
    const change = {action: 'save', revision: initial.revision, entries: [{...personal, raw: 'not persisted'}]}
    const attempts = await Promise.all([post(change), post(change)])
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409])
  })

  test('persists saved entries across a restart, rejects stale revisions and accepts the current one', async () => {
    const first = await start('persist.json')
    const initial = await (await first.post(read)).json()
    const change = {action: 'save', revision: initial.revision, entries: [{...personal, raw: 'not persisted'}]}
    assert.equal((await first.post(change)).status, 200)
    await new Promise(resolve => first.server.close(resolve))
    const {post} = await first.open()
    const saved = await (await post(read)).json()
    assert.deepEqual(saved.entries, [personal])
    assert.equal((await post({...change, entries: []})).status, 409)
    assert.equal((await post({...change, revision: saved.revision, entries: []})).status, 200)
    assert.deepEqual((await (await post(read)).json()).entries, [])
  })

  test('a damaged dictionary file fails the save with 500 and is left untouched', async () => {
    const {post, dictionaryPath} = await start('damaged.json')
    const initial = await (await post(read)).json()
    const change = {action: 'save', revision: initial.revision, entries: [{...personal, raw: 'not persisted'}]}
    await writeFile(dictionaryPath, 'invalid')
    assert.equal((await post(change)).status, 500)
    assert.equal(await readFile(dictionaryPath, 'utf8'), 'invalid')
  })
})
