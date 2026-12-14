import assert from 'node:assert/strict'
import {describe, test} from 'node:test'
import {score} from '../tools/score.mjs'

const ref = [{start: 0, end: 1, text: '測試AB', speaker: '林'}]

describe('score: CER and speaker midpoint accuracy', () => {
  test('identical transcript with matching speaker scores perfectly', () => {
    assert.deepEqual(score(ref, ref, {林: '林'}), {cer: 0, correct: 1, total: 1, midpointAccuracy: 1})
  })

  test('one wrong character out of four gives CER 0.25', () => {
    assert.equal(score(ref, [{...ref[0], text: '測試AC'}], {}).cer, 0.25)
  })

  test('a speaker mapped to the wrong name gives midpoint accuracy 0', () => {
    assert.equal(score(ref, ref, {林: '張'}).midpointAccuracy, 0)
  })

  test('an empty hypothesis gives CER 1', () => {
    assert.deepEqual(score(ref, [], {}), {cer: 1, correct: 0, total: 1, midpointAccuracy: 0})
  })

  test('rejects an empty reference', () => {
    assert.throws(() => score([], ref, {}))
  })

  test('rejects a hypothesis that is not an array', () => {
    assert.throws(() => score(ref, {}, {}))
  })

  test('rejects a hypothesis row with empty text', () => {
    assert.throws(() => score(ref, [{...ref[0], text: ''}], {}))
  })

  test('normalizes width, case, spacing and punctuation and maps hypothesis speakers', () => {
    const mixed = [...ref, {start: 1, end: 2, text: 'ＦＰ１６。', speaker: '王'}]
    assert.deepEqual(score(mixed, [...ref, {start: 1, end: 2, text: 'fp 16', speaker: 'B'}], {林: '林', B: '王'}),
      {cer: 0, correct: 2, total: 2, midpointAccuracy: 1})
  })

  test('dropping the second row raises CER to 0.5 and halves midpoint accuracy', () => {
    const mixed = [...ref, {start: 1, end: 2, text: 'ＦＰ１６。', speaker: '王'}]
    assert.deepEqual(score(mixed, ref, {林: '林'}), {cer: 0.5, correct: 1, total: 2, midpointAccuracy: 0.5})
  })

  test('overlapping reference speakers are excluded from the midpoint count', () => {
    const overlap = [...ref, {...ref[0], speaker: '王'}]
    assert.deepEqual(score(overlap, overlap, {}), {cer: 0, correct: 0, total: 0, midpointAccuracy: null})
  })

  test('overlapping hypothesis speakers do not count as correct', () => {
    const overlap = [...ref, {...ref[0], speaker: '王'}]
    assert.equal(score(ref, overlap, {林: '林'}).midpointAccuracy, 0)
  })
})
