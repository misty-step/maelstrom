import { readFileSync } from 'node:fs'
import { decide } from './decision'
const result = decide(JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8')))
console.log(JSON.stringify(result, null, 2))
if (!result.advance) process.exitCode = 1
