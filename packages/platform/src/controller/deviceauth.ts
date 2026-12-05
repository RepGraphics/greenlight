import type { IDeviceCodeAuth, IDeviceCodeVerify } from 'xal-node/dist/msal.js'
import type { IUserToken } from 'xal-node/dist/lib/tokens/usertoken.js'
import type { IXstsToken } from 'xal-node/dist/lib/tokens/xststoken.js'
import type { IStreamToken } from 'xal-node/dist/lib/tokens/streamingtoken.js'

const clientId = '1f907974-e22b-4810-a9de-d9647380c97e'
const scope = 'xboxlive.signin openid profile offline_access'
const oauth = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/'
const xboxHeaders = {
    'Content-Type': 'application/json',
    'x-xbl-contract-version': '1',
    Origin: 'https://www.xbox.com',
    Referer: 'https://www.xbox.com/',
}

function wait(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        signal?.throwIfAborted()
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', abort)
            resolve()
        }, ms)
        const abort = () => {
            clearTimeout(timer)
            reject(signal?.reason)
        }
        signal?.addEventListener('abort', abort, {once: true})
    })
}

// Match the V3 MSAL exchanges using the app's HTTPS transport.
export default class DeviceAuth {
    private deviceCode?: { code: string; expiresAt: number; interval: number }

    constructor(private readonly transport: typeof fetch) {}

    private post(url: string, headers: HeadersInit, body: string, signal?: AbortSignal) {
        const deadline = AbortSignal.timeout(15000)
        return this.transport(url, {
            method: 'POST', headers, body, redirect: 'error', cache: 'no-store',
            signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        })
    }

    private form(endpoint: 'devicecode' | 'token', params: Record<string, string>, signal?: AbortSignal) {
        return this.post(oauth + endpoint, {'Content-Type': 'application/x-www-form-urlencoded'},
            new URLSearchParams({client_id: clientId, ...params}).toString(), signal)
    }

    async startMsalAuth(signal?: AbortSignal): Promise<IDeviceCodeAuth> {
        this.deviceCode = undefined
        const response = await this.form('devicecode', { scope }, signal)
        if (!response.ok) throw Error('Microsoft sign-in is unavailable')
        const data = await response.json() as IDeviceCodeAuth
        signal?.throwIfAborted()
        if (!data?.device_code || !Number.isFinite(data.expires_in) || data.expires_in < 1 || data.expires_in > 3600) {
            throw Error('Invalid Microsoft sign-in challenge')
        }
        const interval = Number.isFinite(data.interval) && data.interval > 0 ? Math.max(1, data.interval) : 5
        this.deviceCode = {code: data.device_code, expiresAt: Date.now() + data.expires_in * 1000, interval}
        return data
    }

    async verifyDeviceCode(code: string, signal?: AbortSignal): Promise<IDeviceCodeVerify> {
        const challenge = this.deviceCode
        if (!challenge || challenge.code !== code) throw Error('Microsoft sign-in challenge is no longer active')
        this.deviceCode = undefined
        let interval = challenge.interval * 1000
        while (Date.now() + interval < challenge.expiresAt) {
            await wait(interval, signal)
            if (Date.now() >= challenge.expiresAt) break
            const response = await this.form('token', {
                grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: code,
            }, signal).catch(() => {
                signal?.throwIfAborted()
                return undefined
            })
            if (!response || response.status === 408 || response.status >= 500) {
                // Keep the same challenge through a temporary disconnect and poll less often.
                if (interval < 60_000) interval = Math.min(interval * 2, 60_000)
                continue
            }
            if (response.ok) return this.userToken(await response.json())
            if (response.status !== 400 && response.status !== 429) throw Error('Microsoft sign-in is unavailable')
            const data = response.status === 400 ? await response.json() as {error?: string} : {error: 'slow_down'}
            if (data.error === 'slow_down') interval += 5000
            else if (data.error !== 'authorization_pending') throw Error('Microsoft sign-in ended')
        }
        throw Error('Microsoft sign-in expired')
    }

    private userToken(data: IDeviceCodeVerify): IDeviceCodeVerify {
        if (!data || typeof data.access_token !== 'string' || !data.access_token ||
            typeof data.refresh_token !== 'string' || !data.refresh_token ||
            typeof data.scope !== 'string' || typeof data.token_type !== 'string' ||
            typeof data.id_token !== 'string' || !Number.isFinite(data.expires_in) || !Number.isFinite(data.ext_expires_in)) {
            throw Error('Invalid Microsoft token response')
        }
        return data
    }

    async refreshUserToken(token: IUserToken, signal?: AbortSignal) {
        const response = await this.form('token', {grant_type: 'refresh_token', refresh_token: token.refresh_token, scope}, signal)
        if (!response.ok) throw Error('Microsoft sign-in has expired')
        return {data: this.userToken(await response.json())}
    }

    private async xboxToken(url: string, body: object, signal?: AbortSignal): Promise<IXstsToken> {
        const response = await this.post(url, xboxHeaders, JSON.stringify(body), signal)
        if (!response.ok) throw Error('Xbox sign-in failed')
        const data = await response.json() as IXstsToken
        if (!data?.Token || typeof data.Token !== 'string') throw Error('Invalid Xbox token response')
        return data
    }

    private async authorize(token: IUserToken, relyingParty: string, signal?: AbortSignal) {
        const user = await this.xboxToken('https://user.auth.xboxlive.com/user/authenticate', {
            Properties: {AuthMethod: 'RPS', RpsTicket: 'd=' + token.access_token, SiteName: 'user.auth.xboxlive.com'},
            RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT',
        }, signal)
        return this.xboxToken('https://xsts.auth.xboxlive.com/xsts/authorize', {
            Properties: {SandboxId: 'RETAIL', UserTokens: [user.Token]},
            RelyingParty: relyingParty, TokenType: 'JWT',
        }, signal)
    }

    async getWebToken(token: IUserToken, signal?: AbortSignal) {
        return {data: await this.authorize(token, 'http://xboxlive.com', signal)}
    }

    private async streamingToken(token: string, offering: 'xhome' | 'xgpuweb' | 'xgpuwebf2p', signal?: AbortSignal) {
        const response = await this.post('https://' + offering + '.gssv-play-prod.xboxlive.com/v2/login/user',
            {'Content-Type': 'application/json', 'x-gssv-client': 'XboxComBrowser'},
            JSON.stringify({token, offeringId: offering}), signal)
        if (!response.ok) throw Error('Xbox streaming is unavailable')
        const data = await response.json() as IStreamToken
        if (!data || typeof data.gsToken !== 'string' || !data.gsToken || !Array.isArray(data.offeringSettings?.regions)) {
            throw Error('Invalid Xbox streaming token response')
        }
        return {data}
    }

    async getStreamingTokens(token: IUserToken, signal?: AbortSignal) {
        const xbox = await this.authorize(token, 'http://gssv.xboxlive.com/', signal)
        const xHomeToken = await this.streamingToken(xbox.Token, 'xhome', signal)
        const xCloudToken = await this.streamingToken(xbox.Token, 'xgpuweb', signal).catch(() => {
            signal?.throwIfAborted()
            return this.streamingToken(xbox.Token, 'xgpuwebf2p', signal).catch(() => {
                signal?.throwIfAborted()
                return undefined
            })
        })
        return {xHomeToken, xCloudToken}
    }
}
