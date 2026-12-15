// Run once on a trusted operator machine. Only the digest goes to D1.
// Re-running after a connectivity failure safely installs the same key.
import { randomBytes, createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
const scope = process.argv[2]
if (!['--remote', '--local'].includes(scope)) throw Error('Choose --local or --remote.')
const dir = join(homedir(), '.config', 'maelstrom')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const path = join(dir, scope === '--remote' ? 'operator-key.txt' : 'local-operator-key.txt')
try {
  writeFileSync(path, randomBytes(32).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 })
} catch (e) {
  if (e.code !== 'EEXIST') throw e
}
const key = readFileSync(path, 'utf8').trim()
if (!/^[A-Za-z0-9_-]{43}$/.test(key) || statSync(path).mode & 0o077)
  throw Error('Check key format and private file permissions.')
const digest = createHash('sha256').update(key).digest('hex')
execFileSync(
  'node_modules/.bin/wrangler',
  [
    'd1',
    'execute',
    'wildmagic',
    scope,
    '--command',
    "INSERT OR IGNORE INTO studio_operators(digest,created) VALUES('" + digest + "',unixepoch()*1000)",
  ],
  { stdio: 'ignore' },
)
console.log('Operator key installed from ' + path)
