import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { createOnDeviceRouter } from '@greenlight/platform/ondevice'
import {isAndroidHttpStatus, isAndroidRequestFailure} from '../../../desktop/renderer/lib/androidconnectiondiagnostics'
import {trackAndroidConnectionRequest} from './androidconnectiontrace'

type BridgeReply = {id: number; status?: number; body?: string; failure?: unknown}
type Bridge = {
    postMessage(message: string): void
    onmessage: ((event: MessageEvent<string>) => void) | null
}

function androidFetch(bridge: Bridge): typeof fetch {
    let sequence = 0
    const requests = new Map<number, (reply?: BridgeReply) => void>()
    bridge.onmessage = event => {
        try {
            const reply: BridgeReply = JSON.parse(event.data)
            requests.get(reply.id)?.(reply)
        } catch {
            // A malformed reply never results in a successful request.
        }
    }

    return async (input, init) => {
        const request = new Request(input, init)
        const body = request.body ? await request.text() : null
        const signal = request.signal
        signal.throwIfAborted()
        const id = ++sequence
        const record = trackAndroidConnectionRequest(request.url, request.method)
        return new Promise<Response>((resolve, reject) => {
            const cleanup = () => {
                clearTimeout(timer)
                requests.delete(id)
                signal.removeEventListener('abort', cancel)
            }
            const cancel = () => {
                cleanup()
                record?.({failure: !signal.aborted || signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled'})
                try { bridge.postMessage(JSON.stringify({cancel: id})) } catch {}
                reject(signal.reason ?? new Error('Xbox request timed out'))
            }
            const timer = setTimeout(cancel, 20000)
            signal.addEventListener('abort', cancel, {once: true})
            requests.set(id, reply => {
                cleanup()
                const status = reply?.status
                if (!reply || !isAndroidHttpStatus(status)) {
                    record?.({failure: isAndroidRequestFailure(reply?.failure) ? reply.failure : 'response'})
                    reject(new Error('Microsoft or Xbox request unavailable'))
                    return
                }
                try {
                    const response = new Response([204, 205, 304].includes(status) ? null : reply.body ?? '', {
                        status, headers: {'Content-Type': 'application/json'},
                    })
                    record?.({status})
                    resolve(response)
                } catch {
                    record?.({failure: 'response'})
                    reject(new Error('Invalid Xbox response'))
                }
            })
            try {
                bridge.postMessage(JSON.stringify({
                    id, url: request.url, method: request.method,
                    headers: Object.fromEntries(request.headers), body,
                }))
            } catch {
                requests.get(id)?.()
            }
        })
    }
}

const origin = 'https://appassets.androidplatform.net'
let localFetch: typeof fetch | undefined

export function fetchAndroidRpc(input: RequestInfo | URL, init?: RequestInit) {
    const webView = window as Window & { greenlightXbox?: Bridge }
    if (window.location.origin !== origin || !webView.greenlightXbox) {
        return Promise.reject(new Error('The Android client requires an updated Android System WebView'))
    }
    if (!localFetch) {
        const router = createOnDeviceRouter(androidFetch(webView.greenlightXbox))
        localFetch = (resource, options) => fetchRequestHandler({
            req: new Request(resource, options),
            endpoint: '/trpc',
            allowMethodOverride: true,
            router,
        })
    }
    return localFetch(input, init)
}
