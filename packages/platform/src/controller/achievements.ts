import { z } from 'zod'
import Http from '../lib/http.js'
import type { WebToken } from '../types/webtoken.js'

const score = z.union([z.number().int().nonnegative(), z.string().regex(/^\d{1,10}$/).transform(Number)])
    .nullish().transform(value => value ?? undefined)
const titleId = z.union([z.string(), z.number().int()]).transform(String).pipe(z.string().regex(/^\d{1,10}$/))
const game = z.object({
    titleId,
    name: z.string().trim().min(1).max(256),
    earnedAchievements: score,
    currentGamerscore: score,
    maxGamerscore: score,
    displayImage: z.string().max(2048).nullish(),
    lastUnlock: z.unknown().optional().transform(value => {
        const timestamp = typeof value === 'string' ? Date.parse(value) : NaN
        return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : undefined
    }),
})

const titleArt = z.object({titleId, displayImage: z.unknown().optional(), images: z.unknown().optional()})
const artImage = z.object({type: z.string(), url: z.string().min(1).max(2048)})
const artTypes = ['Tile', 'FeaturePromotionalSquareArt', 'BoxArt', 'Poster']

const achievement = z.object({
    id: z.string().min(1).max(128),
    serviceConfigId: z.string().max(128).nullish(),
    name: z.string().trim().max(256).nullish(),
    progressState: z.string().max(64).nullish(),
    isSecret: z.boolean().nullish(),
    description: z.string().max(2000).nullish(),
    lockedDescription: z.string().max(2000).nullish(),
    rewards: z.array(z.object({type: z.string(), value: z.string()})).nullish(),
    titleAssociations: z.array(z.object({name: z.string().max(256).nullish()})).nullish(),
}).transform(item => {
    const unlocked = item.progressState === 'Achieved'
    const hidden = Boolean(item.isSecret) && !unlocked
    const reward = item.rewards?.find(entry => entry.type === 'Gamerscore')?.value
    return {
        id: (item.serviceConfigId || '') + ':' + item.id,
        name: hidden ? 'Secret achievement' : item.name || 'Unnamed achievement',
        description: hidden ? 'Unlock this achievement to reveal its details.' : (unlocked ? item.description : item.lockedDescription) || undefined,
        gamerscore: !hidden && reward && /^\d{1,6}$/.test(reward) ? Number(reward) : undefined,
        game: item.titleAssociations?.[0]?.name || undefined,
        unlocked,
    }
})

const pageSize = 50
const readPage = <Item>(schema: z.ZodType<Item>, items: unknown, paging: unknown) => {
    if (!Array.isArray(items)) throw Error('Invalid Xbox achievements response')
    const matches = items.slice(0, pageSize).flatMap(item => {
        const parsed = schema.safeParse(item)
        return parsed.success ? [parsed.data] : []
    })
    const {data: next} = z.object({continuationToken: z.string().min(1).max(4096)}).safeParse(paging)
    return {items: matches, next: next?.continuationToken}
}

type Account = { token: WebToken; xuid: string; continuationToken?: string }

function xboxHeaders(token: WebToken) {
    if (!token.uhs || !token.token) throw Error('Xbox sign-in is required')
    return {
        Authorization: 'XBL3.0 x=' + token.uhs + ';' + token.token,
        Accept: 'application/json', 'Accept-Language': 'en-US', 'x-xbl-contract-version': '2',
    }
}

export default class AchievementsController {
    private readonly http: Http

    constructor(request: typeof fetch) {
        this.http = new Http(request)
    }

    private async get(account: Account, titleId: string | undefined, signal?: AbortSignal) {
        const headers = xboxHeaders(account.token)
        const params = new URLSearchParams({maxItems: String(pageSize)})
        if (titleId) params.set('titleid', titleId)
        if (account.continuationToken) params.set('continuationToken', account.continuationToken)
        const base = '/users/xuid(' + account.xuid + ')'
        const path = base + (titleId ? '/achievements' : '/history/titles') + '?' + params
        try {
            const response = await this.http.getRequest('achievements.xboxlive.com', path, headers, 'GET', signal)
            return response.data as {titles?: unknown; achievements?: unknown; pagingInfo?: unknown} | null
        } catch {
            signal?.throwIfAborted()
            throw Error('Xbox achievements are unavailable')
        }
    }

    async games(account: Account, signal?: AbortSignal) {
        const response = await this.get(account, undefined, signal)
        return readPage(game, response?.titles, response?.pagingInfo)
    }

    async artwork(account: Account, signal?: AbortSignal) {
        const headers = xboxHeaders(account.token)
        const path = '/users/xuid(' + account.xuid + ')/titles/titlehistory/decoration/image'
        try {
            const {data} = await this.http.getRequest('titlehub.xboxlive.com', path, headers, 'GET', signal)
            const rows: unknown = data?.titles
            if (!Array.isArray(rows)) throw Error('Invalid Xbox title history')
            return rows.slice(0, 2000).flatMap((value: unknown) => {
                const {data: title} = titleArt.safeParse(value)
                if (!title) return []
                const urls = typeof title.displayImage === 'string' && title.displayImage.length <= 2048 ? [title.displayImage] : []
                const images = new Map<string, string>()
                if (Array.isArray(title.images)) {
                    for (const item of title.images.slice(0, 60)) {
                        const {data: image} = artImage.safeParse(item)
                        if (image && artTypes.includes(image.type) && !images.has(image.type)) images.set(image.type, image.url)
                    }
                }
                for (const type of artTypes) {
                    const url = images.get(type)
                    if (url && !urls.includes(url)) urls.push(url)
                }
                return urls.length ? [{titleId: title.titleId, urls}] : []
            })
        } catch {
            signal?.throwIfAborted()
            throw Error('Xbox title artwork is unavailable')
        }
    }

    async details(account: Account & {titleId: string}, signal?: AbortSignal) {
        const response = await this.get(account, account.titleId, signal)
        return readPage(achievement, response?.achievements, response?.pagingInfo)
    }
}
