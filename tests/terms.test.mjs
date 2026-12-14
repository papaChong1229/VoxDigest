import assert from 'node:assert/strict'
import {describe, test} from 'node:test'
import {termGroups, personalReview, validateDictionary} from '../app/terms.mjs'

const personal = {before: 'V.R+', after: 'VRAM', cues: ['模型']}
const speech = [{text: '模型 v.r+ 和 V.R+，XV.R+ 不改'}, {text: 'V.R+'}]

describe('termGroups', () => {
  test('groups similar spellings by position and lists the rows of each variant', () => {
    const terms = termGroups(['Pass Two VRAM', 'pass two VRAN', 'Paste Two VRAN', 'Pace Two'].map(text => ({text})))
    assert.deepEqual(terms.map(g => g.map(v => [v.text, [...v.ids]])), [
      [['Pass Two', [0, 1]], ['Paste Two', [2]], ['Pace Two', [3]]],
      [['VRAM', [0]], ['VRAN', [1, 2]]]
    ])
  })

  test('returns no groups when only case or digits differ', () => {
    assert.deepEqual(termGroups(['FP16 Pass Two', 'FP16 pass two', 'FP32 Pace，再談 Two'].map(text => ({text}))), [])
  })
})

describe('personalReview', () => {
  test('suggests edits only where the cue matches and the term is a whole word', () => {
    const suggestions = personalReview(speech, [], [personal])
    assert.deepEqual(suggestions.map(g => g.edits.map(e => e.at)), [[3, 10]])
  })

  test('returns nothing once the dictionary is empty', () => {
    const suggestions = personalReview(speech, [], [personal])
    assert.deepEqual(personalReview(speech, suggestions, []), [])
  })

  test('keeps an accepted edit when the dictionary is empty', () => {
    const suggestions = personalReview(speech, [], [personal])
    suggestions[0].edits[0].accepted = true
    assert.equal(personalReview(speech, suggestions, [])[0].edits.length, 1)
  })

  test('keeps the replacement of an accepted edit when the dictionary entry changes', () => {
    const suggestions = personalReview(speech, [], [personal])
    suggestions[0].edits[0].accepted = true
    assert.equal(personalReview(speech, suggestions, [{...personal, after: 'other'}])[0].edits[0].after, 'VRAM')
  })
})

describe('validateDictionary', () => {
  test('rejects a duplicate entry ignoring case', () => {
    assert.throws(() => validateDictionary([personal, {...personal, before: 'v.r+'}]), /已在詞庫/)
  })

  test('rejects an entry with an empty before field', () => {
    assert.throws(() => validateDictionary([{...personal, before: ''}]), /填寫/)
  })
})
