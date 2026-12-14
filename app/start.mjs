import {app} from './server.mjs'
app(process.argv[2]===undefined ? undefined : Number(process.argv[2])).listen(8765,'127.0.0.1',()=>console.log('VoxDigest http://127.0.0.1:8765'))
