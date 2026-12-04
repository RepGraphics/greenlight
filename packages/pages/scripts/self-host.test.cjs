const assert = require('node:assert/strict')
const {spawn, spawnSync} = require('node:child_process')
const {once} = require('node:events')
const {createServer} = require('node:net')
const {resolve} = require('node:path')
const {test} = require('node:test')

const server = resolve(__dirname, '../dist/self-host/server.cjs')
const username = 'preview'
const password = 'test-fixture-only'
const auth = 'Basic ' + Buffer.from(username + ':' + password).toString('base64')

test('self-host with missing credentials exits before serving', () => {
    const env = {...process.env, STREAMCLOUD_USERNAME: '', STREAMCLOUD_PASSWORD: ''}
    const result = spawnSync(process.execPath, [server], {env, encoding: 'utf8', timeout: 5000})
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Set STREAMCLOUD_USERNAME/)
})

test('site credentials protect the HTML, bundled assets and Xbox RPC', {timeout: 15000}, async t => {
    const portFinder = createServer()
    portFinder.listen(0, '127.0.0.1')
    await once(portFinder, 'listening')
    const port = portFinder.address().port
    await new Promise(resolve => portFinder.close(resolve))

    const env = {...process.env, STREAMCLOUD_USERNAME: username, STREAMCLOUD_PASSWORD: password, STREAMCLOUD_PORT: String(port)}
    const child = spawn(process.execPath, [server], {env, stdio: ['ignore', 'pipe', 'inherit']})
    t.after(() => child.kill())
    await Promise.race([
        once(child.stdout, 'data'),
        once(child, 'exit').then(([code]) => { throw Error('Self-host stopped with code ' + code) }),
    ])

    const root = 'http://127.0.0.1:' + port
    const get = (route, authorization) => fetch(root + route, {redirect:'manual', headers:authorization ? {authorization} : {}})
    const denied = await get('/home/')
    assert.equal(denied.status, 401)
    assert.match(denied.headers.get('www-authenticate'), /^Basic realm="StreamCloud"/)
    assert.match(denied.headers.get('cache-control'), /no-store/)
    assert.equal((await get('/home/', 'Basic ' + Buffer.from(username + ':mistyped').toString('base64'))).status, 401)

    const home = await get('/', auth)
    assert.equal(home.status, 302)
    assert.equal(home.headers.get('location'), '/home/')
    const page = await get('/home/', auth)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /StreamCloud/)
    assert.equal((await get('/images/streamcloud.svg')).status, 401)
    assert.equal((await get('/images/streamcloud.svg', auth)).status, 200)

    const rpc = authorization => fetch(root + '/trpc/ping', {
        method:'POST',
        headers:{'Content-Type':'application/json', ...authorization && {authorization}},
        body:'null',
    })
    assert.equal((await rpc()).status, 401)
    const ping = await rpc(auth)
    assert.equal(ping.status, 200)
    assert.equal((await ping.json()).result.data, 'pong')
})
