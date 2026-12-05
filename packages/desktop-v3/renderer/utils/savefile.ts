type SaveResult = 'downloaded' | 'saved' | 'cancelled'
type ReplyState = 'ready' | 'saved' | 'cancelled' | 'failed'
type ExportBridge = {
    postMessage(message: string): void
    onmessage: ((event: MessageEvent<string>) => void) | null
}

const chunkSize = 256 * 1024
let exporting = false

async function saveOnAndroid(blob: Blob, name: string): Promise<SaveResult> {
    const view = window as Window & {greenlightExport?: ExportBridge}
    const bridge = view.greenlightExport
    if (!bridge || window.location.origin !== 'https://appassets.androidplatform.net') throw Error('Android file saving is unavailable')
    if (exporting) throw Error('A file is already being saved')
    const id = crypto.randomUUID()
    exporting = true

    const request = (action: string, data: object = {}) => new Promise<ReplyState>((resolve, reject) => {
        // The final reply includes the time the user spends in the system picker.
        const timeout = action === 'save' ? undefined : window.setTimeout(() => reject(Error('File transfer timed out')), 20000)
        bridge.onmessage = event => {
            try {
                const reply = JSON.parse(event.data) as {id?: string; state?: ReplyState}
                if (reply.id !== id || !reply.state) return
                window.clearTimeout(timeout)
                resolve(reply.state)
            } catch { /* Ignore malformed or unrelated messages. */ }
        }
        try { bridge.postMessage(JSON.stringify({id, action, ...data})) }
        catch (error) { window.clearTimeout(timeout); reject(error) }
    })
    try {
        const mime = blob.type.split(';', 1)[0]
        if (await request('begin', {name, mime, size: blob.size}) !== 'ready') throw Error('File unavailable')
        for (let offset = 0; offset < blob.size; offset += chunkSize) {
            const chunk = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer())
            let binary = ''
            for (let index = 0; index < chunk.length; index += 8192) {
                binary += String.fromCharCode(...chunk.subarray(index, index + 8192))
            }
            if (await request('chunk', {offset, base64: btoa(binary)}) !== 'ready') throw Error('File transfer failed')
        }
        const result = await request('save')
        if (result === 'saved' || result === 'cancelled') return result
        throw Error('Couldn’t save the file')
    } catch (error) {
        try { bridge.postMessage(JSON.stringify({id, action: 'cancel'})) } catch {}
        throw error
    } finally {
        bridge.onmessage = null
        exporting = false
    }
}

export async function saveWebFile(blob: Blob, name: string): Promise<SaveResult> {
    if (process.env.NEXT_PUBLIC_BUILD_TARGET === 'android') return saveOnAndroid(blob, name)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    try {
        link.href = url
        link.download = name
        document.body.appendChild(link)
        link.click()
        return 'downloaded'
    } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
}
