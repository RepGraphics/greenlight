import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, readdir, rm, utimes} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {ArtworkCache} from '../../../desktop-v3/main/artworkcache'
import {xboxStoreArtwork} from '../../../desktop-v3/shared/xboxart'

const source = 'https://store-images.s-microsoft.com/game?width=320'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJ+8AAAAASUVORK5CYII=', 'base64')

test('legacy TitleHub artwork is upgraded to HTTPS on the exact Microsoft Store image hosts', () => {
    assert.equal(xboxStoreArtwork('http://store-images.s-microsoft.com/image/title', 112), 'https://store-images.s-microsoft.com/image/title?w=112')
    assert.equal(xboxStoreArtwork('http://store-images.microsoft.com/image/title?width=100', 112), 'https://store-images.microsoft.com/image/title?width=100')
    assert.equal(xboxStoreArtwork('http://store-images.microsoft.com.example.org/image/title', 112), undefined)
    assert.equal(xboxStoreArtwork('http://store-images.microsoft.com:123/image/title', 112), undefined)
    assert.equal(xboxStoreArtwork('http://images-eds.xboxlive.com/image/title', 112), undefined)
})

test('game artwork downloads once and reopens from disk offline', async t => {
    const directory = await mkdtemp(join(tmpdir(), 'greenlight-artwork-'))
    t.after(() => rm(directory, {recursive: true, force: true}))

    let downloads = 0
    const cache = new ArtworkCache(directory, async (url, options) => {
        downloads++
        assert.equal(url, source)
        assert.equal(options?.credentials, 'omit')
        assert.equal(options?.redirect, 'error')
        return new Response(png)
    })
    const [first, second] = await Promise.all([cache.load(source), cache.load(source + '#preview')])
    assert.equal(downloads, 1)
    assert.equal(first?.mime, 'image/png')
    assert.deepEqual(first, second)
    assert.deepEqual(Buffer.from(first!.data), png)

    const offline = new ArtworkCache(directory, async () => {
        downloads++
        throw Error('Offline')
    })
    assert.deepEqual(await offline.load(source), first)
    assert.equal(downloads, 1)
    assert.equal(await offline.load(source.replace('320', '960')), null)
    assert.equal(downloads, 2)

    const [entry] = await readdir(directory)
    const old = new Date('2020-01-01T00:00:00Z')
    await utimes(join(directory, entry), old, old)
    assert.deepEqual(await offline.load(source), first)
    assert.equal(downloads, 3)

    const replacement = Buffer.concat([png, Buffer.from([42])])
    const online = new ArtworkCache(directory, async () => new Response(replacement))
    const refreshed = await online.load(source)
    assert.deepEqual(Buffer.from(refreshed!.data), replacement)
    assert.deepEqual(await offline.load(source), refreshed)
    assert.deepEqual(await readdir(directory), [entry])
})

test('artwork cache rejects untrusted URLs, responses that are not images, and oversized bodies', async t => {
    const directory = await mkdtemp(join(tmpdir(), 'greenlight-artwork-'))
    t.after(() => rm(directory, {recursive: true, force: true}))

    let downloads = 0
    const cache = new ArtworkCache(directory, async url => {
        downloads++
        if (String(url).includes('large')) {
            return new Response(new ReadableStream({start(controller) {
                controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1))
                controller.close()
            }}))
        }
        return new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', {headers: {'content-type': 'image/png'}})
    })
    assert.equal(await cache.load('http://store-images.s-microsoft.com/game'), null)
    assert.equal(await cache.load('https://store-images.s-microsoft.com.example.org/game'), null)
    assert.equal(downloads, 0)
    assert.equal(await cache.load(source), null)
    assert.equal(await cache.load(source + '&large=1'), null)
    assert.equal(downloads, 2)
    assert.deepEqual(await readdir(directory), [])
})
