import assert from 'node:assert/strict'
import {describe, test} from 'node:test'
import {bridge, sample} from '../core.mjs'

const item = {kind: '待辦', text: '測試 ONNX Runtime FP16', owner: 'Amy', due: '下週五', sources: [2, 4, 5]}
const model = 'fixture-only'

function run(scenario) {
  const attempts = []
  const local = bridge(18458, async (url, options) => {
    if (url.endsWith('/models')) return Response.json({data: [{id: model}]})
    attempts.push(JSON.parse(options.body))
    const valid = scenario === 'recover' && attempts.length === 2
    const content = JSON.stringify([valid ? item : {...item, sources: [sample.length + 1]}])
    return Response.json({model, choices: [{finish_reason: scenario === 'length' ? 'length' : 'stop', message: {content}}]})
  }, undefined, scenario !== 'disabled')
  return {attempts, summary: local.summarize(sample, model)}
}

describe('summary bridge retry', () => {
  test('recover: an invalid first answer is retried with a source-constrained schema and then accepted', async () => {
    const {attempts, summary} = run('recover')
    assert.deepEqual((await summary).items, [item])
    assert.equal(attempts.length, 2)
    assert.equal(attempts[0].response_format, undefined)
    assert.deepEqual(attempts[1].response_format.json_schema.schema.items.properties.sources.items.enum, [1, 2, 3, 4, 5])
    assert.deepEqual(attempts[1].messages[1], attempts[0].messages[1])
  })

  test('invalid: a second invalid answer is rejected with a source-number error', async () => {
    const {attempts, summary} = run('invalid')
    await assert.rejects(summary, /來源編號/)
    assert.equal(attempts.length, 2)
    assert.equal(attempts[0].response_format, undefined)
    assert.deepEqual(attempts[1].response_format.json_schema.schema.items.properties.sources.items.enum, [1, 2, 3, 4, 5])
    assert.deepEqual(attempts[1].messages[1], attempts[0].messages[1])
  })

  test('length: a truncated answer is rejected as incomplete without retrying', async () => {
    const {attempts, summary} = run('length')
    await assert.rejects(summary, /未完成/)
    assert.equal(attempts.length, 1)
    assert.equal(attempts[0].response_format, undefined)
  })

  test('disabled: with retry turned off an invalid answer is rejected after one attempt', async () => {
    const {attempts, summary} = run('disabled')
    await assert.rejects(summary, /來源編號/)
    assert.equal(attempts.length, 1)
    assert.equal(attempts[0].response_format, undefined)
  })
})
