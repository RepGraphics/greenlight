export const connectionStageLabels = {
    starting: 'Starting Xbox session',
    waking: 'Waking Xbox',
    assigned: 'Xbox assigned a session',
    provisioning: 'Provisioning Xbox session',
    queued: 'Waiting in the Xbox Cloud Gaming queue',
    authorizing: 'Authorizing Xbox session',
    sdp: 'Negotiating WebRTC',
    ice: 'Exchanging network routes',
    connected: 'Network connected',
    video: 'First video frame decoded',
    reconnecting: 'Network interrupted',
    failed: 'Connection failed',
} as const

export type ConnectionStage = keyof typeof connectionStageLabels
export type ConnectionEvent = {stage: ConnectionStage; elapsedSeconds: number}

const eventLimit = 24
const elapsedLimit = 86400
const isStage = (value: unknown): value is ConnectionStage => typeof value === 'string'
    && Object.prototype.hasOwnProperty.call(connectionStageLabels, value)

export function appendConnectionEvent(events: ConnectionEvent[], stage: ConnectionStage, elapsedSeconds: number): ConnectionEvent[] {
    const last = events.at(-1)
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0 || last?.stage === stage) return events
    const time = Math.round(Math.min(elapsedLimit, elapsedSeconds) * 100) / 100
    if (last && time < last.elapsedSeconds) return events
    const event = {stage, elapsedSeconds: time}
    return events.length < eventLimit ? [...events, event] : [events[0], ...events.slice(2), event]
}

export function readConnectionTimeline(value: unknown): ConnectionEvent[] {
    if (!Array.isArray(value)) return []
    const candidates = value.length > eventLimit ? [value[0], ...value.slice(1 - eventLimit)] : value
    const timeline = candidates.flatMap((item: unknown): ConnectionEvent[] => {
        if (!item || typeof item !== 'object' || !('stage' in item) || !isStage(item.stage)
            || !('elapsedSeconds' in item) || typeof item.elapsedSeconds !== 'number'
            || !Number.isFinite(item.elapsedSeconds) || item.elapsedSeconds < 0 || item.elapsedSeconds > elapsedLimit) return []
        return [{stage: item.stage, elapsedSeconds: item.elapsedSeconds}]
    })
    return timeline.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds)
}
