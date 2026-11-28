import { z } from 'zod'
import Http from '../lib/http.js'
import type { WebToken } from '../types/webtoken.js'

const score = z.union([z.number().int().nonnegative(), z.string().regex(/^\d{1,10}$/).transform(Number)])
    .nullish().transform(value => value ?? undefined)
const game = z.object({
    titleId: z.union([z.string(), z.number().int()]).transform(String).pipe(z.string().regex(/^\d{1,10}$/)),
    name: z.string().trim().min(1).max(256),
    earnedAchievements: score,
    currentGamerscore: score,
    maxGamerscore: score,
    displayImage: z.string().max(2048).nullish(),
})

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

export default class AchievementsController {
    private readonly http: Http

    constructor(request: typeof fetch) {
        this.http = new Http(request)
    }

    private async get(account: Account, titleId: string | undefined, signal?: AbortSignal) {
        if (!account.token.uhs || !account.token.token) throw Error('Xbox sign-in is required')
        const params = new URLSearchParams({maxItems: String(pageSize)})
        if (titleId) params.set('titleid', titleId)
        if (account.continuationToken) params.set('continuationToken', account.continuationToken)
        const base = '/users/xuid(' + account.xuid + ')'
        const path = base + (titleId ? '/achievements' : '/history/titles') + '?' + params
        try {
            const response = await this.http.getRequest('achievements.xboxlive.com', path, {
                Authorization: 'XBL3.0 x=' + account.token.uhs + ';' + account.token.token,
                Accept: 'application/json', 'Accept-Language': 'en-US', 'x-xbl-contract-version': '2',
            }, 'GET', signal)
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

    async details(account: Account & {titleId: string}, signal?: AbortSignal) {
        const response = await this.get(account, account.titleId, signal)
        return readPage(achievement, response?.achievements, response?.pagingInfo)
    }
}
