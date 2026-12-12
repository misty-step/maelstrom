import { checkAccounts, playthrough } from './api-driver.ts'
const url = new URL(process.argv[2] || 'http://127.0.0.1:8787')
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('Remote playtests require HTTPS.')
}
console.log('Playtesting Wild Magic at', url.origin)
await checkAccounts(url.origin)
console.log('Guest upgrade, logout, login and resume passed.')
console.log(await playthrough(url.origin))
