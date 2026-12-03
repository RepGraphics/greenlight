import {
    androidConnectionRequestLimit,
    type AndroidConnectionRequest,
    type AndroidRequestFailure,
    type AndroidRequestStep,
} from '../../../desktop/renderer/lib/androidconnectiondiagnostics'

type TraceResult = {status: number} | {failure: AndroidRequestFailure}
type Trace = {startedAt: number; requests: AndroidConnectionRequest[]}
let active: Trace | undefined
const repeatedReads = new Set<AndroidRequestStep>(['state','sdp-read','ice-read','keepalive'])

function requestStep(url: string, method: string): AndroidRequestStep | undefined {
    if (method === 'POST') {
        if (url === 'https://xccs.xboxlive.com/commands') return 'wake'
        if (url === 'https://login.live.com/oauth20_token.srf') return 'transfer'
    }
    const match = /^https:\/\/[a-z0-9.-]+\.gssv-play-prod(?:xhome|z)?\.xboxlive\.com\/v5\/sessions\/(?:home|cloud)\/[A-Za-z0-9_-]+(?:\/(state|connect|sdp|ice|keepalive))?$/.exec(url)
    if (!match) return
    switch (match[1]) {
        case 'state': return method === 'GET' ? 'state' : undefined
        case 'connect': return method === 'POST' ? 'connect' : undefined
        case 'sdp': return method === 'POST' ? 'sdp-send' : method === 'GET' ? 'sdp-read' : undefined
        case 'ice': return method === 'POST' ? 'ice-send' : method === 'GET' ? 'ice-read' : undefined
        case 'keepalive': return method === 'POST' ? 'keepalive' : undefined
        default: return method === 'DELETE' ? 'stop' : method === 'POST' && url.endsWith('/play') ? 'play' : undefined
    }
}

export function beginAndroidConnectionTrace(startedAt: number) {
    const trace: Trace = {startedAt, requests: []}
    active = trace
    return {
        read: () => trace.requests.slice().sort((left,right) => left.elapsedSeconds - right.elapsedSeconds),
        close: () => { if (active === trace) active = undefined },
    }
}

export function trackAndroidConnectionRequest(url: string, method: string, now = () => performance.now()) {
    const trace = active
    if (!trace) return
    const step = requestStep(url, method)
    if (!step) return
    const startedAt = now()
    return (result: TraceResult) => {
        if (active !== trace) return
        const requests = trace.requests
        const elapsedSeconds = Math.round(Math.min(86400, Math.max(0, (startedAt - trace.startedAt) / 1000)) * 100) / 100
        const durationMs = Math.round(Math.min(60000, Math.max(0, now() - startedAt)))
        const current: AndroidConnectionRequest = {step, elapsedSeconds, durationMs, ...result}
        // Successful polling and keepalives should not overwrite the useful setup results.
        if ('status' in result && result.status < 300 && repeatedReads.has(step)) {
            const earlier = requests.findLast(entry => entry.step === step)
            if (earlier && 'status' in earlier && earlier.status === result.status) return
        }
        if (requests.length === androidConnectionRequestLimit) requests.shift()
        requests.push(current)
    }
}
