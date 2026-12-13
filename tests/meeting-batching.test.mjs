import assert from 'node:assert/strict'
import {describe, test} from 'node:test'
import {sample} from '../core.mjs'
import {summarizeMeeting} from '../meeting.mjs'

const item = {kind: '待辦', text: '測試 ONNX Runtime FP16', owner: 'Amy', due: '下週五', sources: [2, 4, 5]}
const model = 'fixture-only'
const longRows = sample.map(r => ({...r, text: r.text + '測'.repeat(460)}))

function makeNotes() {
  const seen = []
  const notes = {async summarize(rows, id) {
    seen.push(rows)
    assert.equal(id, model)
    if (seen.length === 4) return {items: [{...item, sources: [3, 1, 2, 1]}]}
    return {items: [{...item, sources: [rows.length]}]}
  }}
  return {seen, notes}
}

const oversized = {async summarize() {
  return {items: [{...item, text: '字'.repeat(600), sources: [1]}]}
}}

describe('summarizeMeeting', () => {
  test('splits a long transcript into 3 batches and merges their items with mapped sources', async () => {
    const {seen, notes} = makeNotes()
    const merged = await summarizeMeeting(notes, longRows, model)
    assert.deepEqual(seen.slice(0, 3).flat(), longRows)
    assert.deepEqual(merged.items[0].sources, [2, 4, 5])
    assert.equal(JSON.parse(seen[3][0].text).owner, 'Amy')
    assert.equal(merged.items[0].due, '下週五')
  })

  test('keepSections returns per-batch details alongside the same merged items', async () => {
    const {notes} = makeNotes()
    const merged = await summarizeMeeting(notes, longRows, model)
    const fresh = makeNotes()
    const withDetails = await summarizeMeeting(fresh.notes, longRows, model, undefined, {keepSections: true})
    assert.deepEqual(withDetails.items, merged.items)
    assert.deepEqual(withDetails.details.map(i => i.sources), [[2], [4], [5]])
  })

  test('rejects a single row that is too long for one batch', async () => {
    const {notes} = makeNotes()
    await assert.rejects(summarizeMeeting(notes, [{start: 0, end: 1, text: '長'.repeat(2000), speaker: '林'}], model), /單段文字/)
  })

  test('stops at the first failing batch and propagates its error', async () => {
    let processed = 0
    await assert.rejects(summarizeMeeting({async summarize() {
      if (++processed === 2) throw Error('中斷')
      return {items: [{...item, sources: [1]}]}
    }}, longRows, model), /中斷/)
    assert.equal(processed, 2)
  })

  test('rejects when merged items cannot be shortened below the limit', async () => {
    await assert.rejects(summarizeMeeting(oversized, longRows, model), /無法縮短/)
  })

  test('keepSections falls back to sectional output when merged items cannot be shortened', async () => {
    const sections = await summarizeMeeting(oversized, longRows, model, undefined, {keepSections: true})
    assert.equal(sections.sectional, true)
    assert.deepEqual(sections.items.map(i => i.sources), [[1], [3], [5]])
  })

  test('an already aborted signal rejects a short transcript with AbortError', async () => {
    const {notes} = makeNotes()
    const cancel = new AbortController()
    cancel.abort()
    await assert.rejects(summarizeMeeting(notes, sample, model, cancel.signal), {name: 'AbortError'})
  })

  test('an already aborted signal rejects a long transcript with AbortError', async () => {
    const {notes} = makeNotes()
    const cancel = new AbortController()
    cancel.abort()
    await assert.rejects(summarizeMeeting(notes, longRows, model, cancel.signal), {name: 'AbortError'})
  })
})
