export const androidRequestLabels = {
    wake: 'Wake Xbox',
    play: 'Start session',
    state: 'Check session',
    transfer: 'Request console authorization',
    connect: 'Authorize session',
    'sdp-send': 'Send WebRTC offer',
    'sdp-read': 'Read WebRTC answer',
    'ice-send': 'Send network routes',
    'ice-read': 'Read network routes',
    keepalive: 'Keep session alive',
    stop: 'End session',
} as const

export const androidFailureLabels = {
    blocked: 'Blocked by the app',
    busy: 'Android request queue full',
    dns: 'Host lookup failed',
    tls: 'Secure connection failed',
    timeout: 'Request timed out',
    network: 'Network request failed',
    redirect: 'Unexpected redirect',
    response: 'Invalid response',
    cancelled: 'Request cancelled',
} as const

export type AndroidRequestStep = keyof typeof androidRequestLabels
export type AndroidRequestFailure = keyof typeof androidFailureLabels
type AndroidRequestResult = {status: number} | {failure: AndroidRequestFailure}
export type AndroidConnectionRequest = {
    step: AndroidRequestStep
    elapsedSeconds: number
    durationMs: number
} & AndroidRequestResult

export const androidConnectionRequestLimit = 24
const member = <T extends object>(values: T, value: unknown): value is keyof T =>
    typeof value === 'string' && Object.hasOwn(values, value)
export const isAndroidRequestFailure = (value: unknown): value is AndroidRequestFailure => member(androidFailureLabels, value)
export const isAndroidHttpStatus = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 200 && value <= 599

export function readAndroidConnectionRequests(value: unknown): AndroidConnectionRequest[] {
    if (!Array.isArray(value)) return []
    return value.slice(-androidConnectionRequestLimit).flatMap((row: unknown): AndroidConnectionRequest[] => {
        if (!row || typeof row !== 'object') return []
        const {step, elapsedSeconds, durationMs, status, failure} = row as Partial<AndroidConnectionRequest> & {status?: unknown; failure?: unknown}
        if (!member(androidRequestLabels, step)
            || typeof elapsedSeconds !== 'number' || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0 || elapsedSeconds > 86400
            || typeof durationMs !== 'number' || !Number.isInteger(durationMs) || durationMs < 0 || durationMs > 60000) return []
        const timing = {step, elapsedSeconds, durationMs}
        if (status === undefined && isAndroidRequestFailure(failure)) return [{...timing, failure}]
        if (failure === undefined && isAndroidHttpStatus(status)) return [{...timing, status}]
        return []
    })
}
