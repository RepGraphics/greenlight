import DeviceAuth from './controller/deviceauth.js'
import { createPlatformRouter } from './router.js'
import type { WebToken } from './types/webtoken.js'

export function createOnDeviceRouter(request: typeof fetch) {
    const management = 'https://xccs.xboxlive.com'
    const managementHeaders = {skillplatform: 'RemoteManagement'}
    const authorization = (token: WebToken) => 'XBL3.0 x=' + token.uhs + ';' + token.token
    const deadline = (signal?: AbortSignal) => {
        const timeout = AbortSignal.timeout(15000)
        return signal ? AbortSignal.any([signal, timeout]) : timeout
    }
    async function xboxGet(url: string, token: WebToken, version: string, headers: Record<string, string> = {}, signal?: AbortSignal) {
        if (!token.uhs || !token.token) throw Error('Xbox sign-in is required')
        const response = await request(url, {
            headers: {
                'Accept-Language': 'en-US', Accept: 'application/json', 'Content-Type': 'application/json',
                'x-xbl-contract-version': version, Authorization: authorization(token),
                ...headers,
            },
            redirect: 'error', signal: deadline(signal), cache: 'no-store',
        })
        if (!response.ok) throw Error('Xbox request failed (HTTP ' + response.status + ')')
        return {data: response.status === 204 ? {} : await response.json() as unknown}
    }
    const getConsolesList = (token: WebToken, signal?: AbortSignal) => xboxGet(
        management + '/lists/devices?queryCurrentDevice=false&includeStorageDevices=true', token, '4', managementHeaders, signal)

    return createPlatformRouter({
        request,
        auth: new DeviceAuth(request),
        profile: {
            getCurrentProfile: token => xboxGet('https://profile.xboxlive.com/users/me/profile/settings?settings=GameDisplayName,GameDisplayPicRaw,Gamerscore,Gamertag', token, '3'),
            getFriendsList: token => xboxGet('https://peoplehub.xboxlive.com/users/me/people/social/decoration/preferredcolor,detail,multiplayersummary,presencedetail', token, '2'),
        },
        smartglass: {
            getConsolesList,
            async wakeConsole(token, id, signal) {
                const {data} = await getConsolesList(token, signal)
                const consoles = (data as {result?: unknown} | null)?.result
                if (!Array.isArray(consoles)) throw Error('Xbox console list is unavailable')
                const target = consoles.find(console => console?.id === id)
                if (target?.remoteManagementEnabled !== true) return 'unavailable'
                if (typeof target.powerState === 'string' && target.powerState.trim().toLowerCase() === 'on') return 'already-on'

                const response = await request(management + '/commands', {
                    method: 'POST', redirect: 'error', cache: 'no-store', signal: deadline(signal),
                    headers: {
                        ...managementHeaders, 'x-xbl-contract-version': '4', 'Content-Type': 'application/json',
                        'Accept-Language': 'en-US', Accept: 'application/json', Authorization: authorization(token),
                    },
                    body: JSON.stringify({
                        destination: 'Xbox', type: 'Power', command: 'WakeUp', sessionId: crypto.randomUUID(),
                        sourceId: 'com.microsoft.smartglass', parameters: [], linkedXboxId: id,
                    }),
                })
                await response.body?.cancel().catch(() => {})
                if (!response.ok) throw Error('Xbox rejected the wake request')
                return 'sent'
            },
        },
    })
}
