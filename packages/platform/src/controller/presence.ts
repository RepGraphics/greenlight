import {z} from 'zod'
import Http from '../lib/http.js'
import type {WebToken} from '../types/webtoken.js'

const presenceRecord = z.object({state: z.string(), devices: z.unknown().optional()})
const deviceRecord = z.object({titles: z.array(z.unknown())})
const titleRecord = z.object({
    name: z.string().trim().min(1).max(256),
    state: z.string(),
    placement: z.string().optional(),
    lastModified: z.unknown().optional(),
    timestamp: z.unknown().optional(),
    activity: z.unknown().optional(),
})
const activityRecord = z.object({richPresence: z.string().trim().min(1).max(256)})

export type XboxPresence = {
    state: 'online' | 'away' | 'offline'
    title?: string
    activity?: string
}

function readPresence(input: unknown): XboxPresence {
    const {data} = presenceRecord.safeParse(input)
    const state = data?.state.toLowerCase()
    if (state === 'offline' || state === 'away') return {state}
    if (state !== 'online') throw Error('Invalid Xbox presence')

    let current: {title: string; activity?: string; time: number} | undefined
    const devices: unknown[] = Array.isArray(data?.devices) ? data.devices : []
    for (const entry of devices.slice(0, 16)) {
        const {data: device} = deviceRecord.safeParse(entry)
        if (!device) continue
        for (const value of device.titles.slice(0, 32)) {
            const {data: title} = titleRecord.safeParse(value)
            if (title?.state.toLowerCase() !== 'active') continue
            const placement = typeof title.placement === 'string' ? title.placement.toLowerCase() : ''
            if (placement === 'background' || placement === 'snapped') continue
            const stamp = typeof title.lastModified === 'string' ? title.lastModified : title.timestamp
            const time = (typeof stamp === 'string' && Date.parse(stamp)) || 0
            if (current && current.time >= time) continue
            const {data: activity} = activityRecord.safeParse(title.activity)
            current = {title: title.name, activity: activity?.richPresence, time}
        }
    }

    return current ? {state, title: current.title, activity: current.activity} : {state}
}

export default class PresenceController {
    private readonly http: Http

    constructor(request: typeof fetch) {
        this.http = new Http(request)
    }

    async get(token: WebToken, xuid?: string, signal?: AbortSignal): Promise<XboxPresence> {
        const user = xuid === undefined ? 'me' : 'xuid(' + xuid + ')'
        try {
            const {data} = await this.http.getRequest('userpresence.xboxlive.com', '/users/' + user + '?level=all', {
                Authorization: 'XBL3.0 x=' + token.uhs + ';' + token.token,
                Accept: 'application/json',
                'Accept-Language': 'en-US',
                'x-xbl-contract-version': '3',
            }, 'GET', signal)
            return readPresence(data)
        } catch {
            signal?.throwIfAborted()
            throw Error('Xbox activity is unavailable')
        }
    }
}
