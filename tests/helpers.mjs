export const listen = s => new Promise((ok, no) => s.once('error', no).listen(0, '127.0.0.1', () => ok(s.address().port)))
export const item = {kind: '待辦', text: '測試 ONNX Runtime FP16', owner: 'Amy', due: '下週五', sources: [2, 4, 5]}
export const model = 'fixture-only'

export function within(promise, ms = 5000, what = 'wait') {
  let timer
  const deadline = new Promise((_, reject) => {timer = setTimeout(() => reject(Error(what + ' timeout')), ms)})
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}
