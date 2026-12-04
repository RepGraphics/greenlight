import {createHash, timingSafeEqual} from 'node:crypto'
import {createReadStream, existsSync} from 'node:fs'
import {stat} from 'node:fs/promises'
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http'
import {extname, resolve, sep} from 'node:path'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import worker from '../src/index'
import {isRpcPath} from '../src/rpcpolicy'

const username = process.env.STREAMCLOUD_USERNAME
const password = process.env.STREAMCLOUD_PASSWORD
const port = Number(process.env.STREAMCLOUD_PORT ?? 8787)
const root = resolve(__dirname, 'public')

if (!username || username.includes(':') || !password) {
    throw new Error('Set STREAMCLOUD_USERNAME (without a colon) and STREAMCLOUD_PASSWORD before starting.')
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('STREAMCLOUD_PORT must be an integer between 1 and 65535.')
}
if (!existsSync(resolve(root, 'home/index.html'))) {
    throw new Error('Missing the V3 static assets. Keep the public directory next to server.cjs.')
}

const digest = (value: Uint8Array) => createHash('sha256').update(value).digest()
const expected = digest(Buffer.from(username + ':' + password, 'utf8'))
const contentTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
}

function reply(response: ServerResponse, status: number, message: string) {
    response.writeHead(status, {'Content-Type': 'text/plain; charset=utf-8'})
    response.end(message)
}

async function serve(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    const authorization = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(request.headers.authorization ?? '')
    if (!authorization || !timingSafeEqual(expected, digest(Buffer.from(authorization[1], 'base64')))) {
        response.setHeader('WWW-Authenticate', 'Basic realm="StreamCloud", charset="UTF-8"')
        return reply(response, 401, 'StreamCloud username and password required.')
    }

    const target = request.url ?? ''
    if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) {
        return reply(response, 400, 'Invalid request URL.')
    }
    const url = new URL(target, 'http://127.0.0.1')
    const method = request.method ?? 'GET'
    if (isRpcPath(url.pathname)) {
        const headers = new Headers()
        for (const [name, value] of Object.entries(request.headers)) {
            if (name !== 'authorization' && typeof value === 'string') headers.set(name, value)
        }
        const abort = new AbortController()
        response.once('close', () => abort.abort())
        const body = method === 'GET' || method === 'HEAD' ? undefined : Readable.toWeb(request)
        const input = new Request(url, {
            method, headers, body, signal: abort.signal, duplex: 'half',
        } as RequestInit)
        const output = await worker.fetch(input, undefined, undefined)
        response.writeHead(output.status, Object.fromEntries(output.headers))
        if (output.body && method !== 'HEAD') await pipeline(Readable.fromWeb(output.body), response)
        else response.end()
        return
    }

    if (method !== 'GET' && method !== 'HEAD') {
        response.setHeader('Allow', 'GET, HEAD')
        return reply(response, 405, 'GET or HEAD required.')
    }
    if (url.pathname === '/') {
        response.writeHead(302, {Location: '/home/'})
        return response.end()
    }
    let pathname: string
    try { pathname = decodeURIComponent(url.pathname) }
    catch { return reply(response, 400, 'Invalid asset path.') }
    if (pathname.includes('\\') || pathname.includes('\0')) return reply(response, 400, 'Invalid asset path.')
    const file = resolve(root, '.' + pathname)
    if (!file.startsWith(root + sep)) return reply(response, 404, 'Not Found')
    const found = await stat(file).catch(() => undefined)
    if (found?.isDirectory() && !pathname.endsWith('/')) {
        response.writeHead(308, {Location: url.pathname + '/' + url.search})
        return response.end()
    }
    const asset = found?.isDirectory() ? resolve(file, 'index.html') : file
    const info = await stat(asset).catch(() => undefined)
    if (!info?.isFile()) return reply(response, 404, 'Not Found')
    response.writeHead(200, {
        'Content-Type': contentTypes[extname(asset)] ?? 'application/octet-stream',
        'Content-Length': info.size,
    })
    if (method === 'HEAD') response.end()
    else await pipeline(createReadStream(asset), response)
}

createServer({requestTimeout: 30_000}, (request, response) => {
    void serve(request, response).catch(() => {
        if (response.headersSent) response.destroy()
        else reply(response, 500, 'StreamCloud could not complete the request.')
    })
}).listen(port, '127.0.0.1', () => {
    console.log('StreamCloud listening on http://127.0.0.1:' + port)
})
