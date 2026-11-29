import {randomUUID, createHash} from 'node:crypto'
import {mkdir, readFile, readdir, rename, stat, unlink, utimes, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import type {CachedArtwork} from '../shared/desktopcontracts'
import {xboxImage} from '../shared/xboxart'

const imageLimit = 8 * 1024 * 1024
const cacheLimit = 192 * 1024 * 1024
const fileLimit = 1500
const maxAge = 30 * 24 * 60 * 60 * 1000
const cacheFile = /^[a-f0-9]{64}\.image$/

function contentType(bytes: Buffer) {
    if (bytes.length < 12) return null
    if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
    const header = bytes.toString('ascii', 0, 12)
    if (header.startsWith('RIFF') && header.endsWith('WEBP')) return 'image/webp'
    if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) return 'image/gif'
    if (header.slice(4) === 'ftypavif' || header.slice(4) === 'ftypavis') return 'image/avif'
    return null
}

function artwork(bytes: Buffer): CachedArtwork | null {
    const mime = contentType(bytes)
    return mime ? {mime, data: Uint8Array.from(bytes).buffer} : null
}

type Entry = {size: number; touched: number}

export class ArtworkCache {
    private readonly inFlight = new Map<string, Promise<CachedArtwork | null>>()
    private readonly entries = new Map<string, Entry>()
    private total = 0
    private ready?: Promise<void>
    private writes = Promise.resolve()

    constructor(private readonly directory: string, private readonly request: typeof fetch = fetch) {}

    load(source: unknown): Promise<CachedArtwork | null> {
        const safe = xboxImage(source)
        if (!safe) return Promise.resolve(null)

        const url = new URL(safe)
        url.hash = ''
        const name = createHash('sha256').update(url.href).digest('hex') + '.image'
        const pending = this.inFlight.get(name)
        if (pending) return pending
        if (this.inFlight.size >= 48) return Promise.resolve(null)

        const result = this.readOrFetch(url.href, name).finally(() => this.inFlight.delete(name))
        this.inFlight.set(name, result)
        return result
    }

    private async readOrFetch(url: string, name: string) {
        const filename = join(this.directory, name)
        let stale: CachedArtwork | null = null
        try {
            const info = await stat(filename)
            if (info.isFile() && info.size <= imageLimit) {
                stale = artwork(await readFile(filename))
                if (stale) {
                    const now = Date.now()
                    const entry = this.entries.get(name)
                    if (entry) entry.touched = now
                    await utimes(filename, now / 1000, info.mtime).catch(() => {})
                    if (now - info.mtimeMs < maxAge) return stale
                }
            }
        } catch {
            // Missing or unreadable files can be recovered from the CDN.
        }

        try {
            const bytes = await this.download(url)
            if (!bytes) return stale
            const downloaded = artwork(bytes)
            if (!downloaded) return stale

            const write = this.writes.then(() => this.store(name, bytes))
            this.writes = write.catch(() => {})
            await this.writes
            return downloaded
        } catch {
            return stale
        }
    }

    private async download(url: string) {
        const response = await this.request(url, {credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(7000)})
        if (!response.ok || !response.body || Number(response.headers.get('content-length')) > imageLimit) {
            await response.body?.cancel()
            return null
        }

        const reader = response.body.getReader()
        const chunks: Buffer[] = []
        let size = 0
        try {
            while (true) {
                const chunk = await reader.read()
                if (chunk.done) break
                size += chunk.value.byteLength
                if (size > imageLimit) {
                    await reader.cancel()
                    return null
                }
                chunks.push(Buffer.from(chunk.value))
            }
            return Buffer.concat(chunks, size)
        } finally {
            reader.releaseLock()
        }
    }

    private async scan() {
        await mkdir(this.directory, {recursive: true})
        for (const file of await readdir(this.directory, {withFileTypes: true})) {
            if (!file.isFile()) continue
            const filename = join(this.directory, file.name)
            if (file.name.endsWith('.image.tmp')) {
                await unlink(filename).catch(() => {})
                continue
            }
            if (!cacheFile.test(file.name)) continue
            const info = await stat(filename).catch(() => null)
            if (!info) continue
            this.entries.set(file.name, {size: info.size, touched: info.atimeMs})
            this.total += info.size
        }
    }

    private async store(name: string, bytes: Buffer) {
        this.ready ??= this.scan().catch(error => {
            this.ready = undefined
            throw error
        })
        await this.ready
        const previous = this.entries.get(name)
        const delta = bytes.length - (previous?.size ?? 0)
        const added = previous ? 0 : 1
        if (this.total + delta > cacheLimit || this.entries.size + added > fileLimit) {
            const oldest = [...this.entries].sort((a, b) => a[1].touched - b[1].touched)
            for (const [key, entry] of oldest) {
                if (this.total + delta <= cacheLimit && this.entries.size + added <= fileLimit) break
                if (key === name || this.inFlight.has(key)) continue
                try {
                    await unlink(join(this.directory, key))
                } catch (error) {
                    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') continue
                }
                this.entries.delete(key)
                this.total -= entry.size
            }
            if (this.total + delta > cacheLimit || this.entries.size + added > fileLimit) return
        }

        const temp = join(this.directory, `${randomUUID()}.image.tmp`)
        try {
            await writeFile(temp, bytes, {flag: 'wx'})
            await rename(temp, join(this.directory, name))
        } finally {
            await unlink(temp).catch(() => {})
        }
        this.entries.set(name, {size: bytes.length, touched: Date.now()})
        this.total += delta
    }
}
