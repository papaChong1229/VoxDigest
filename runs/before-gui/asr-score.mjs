import {readFile} from 'node:fs/promises'
import {score} from './score.mjs'
const load=async path=>JSON.parse(await readFile(path,'utf8'))
const [ref,hyp,map]=process.argv.slice(2)
const a=await load(ref),b=await load(hyp)
console.log(score(a.rows??a,b.rows??b,await load(map)))
