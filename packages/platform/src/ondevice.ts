import DeviceAuth from './controller/deviceauth.js'
import { createPlatformRouter } from './router.js'
import type { WebToken } from './types/webtoken.js'

export function createOnDeviceRouter(request: typeof fetch) {
    async function xboxGet(url: string, token: WebToken, version: string, headers: Record<string, string> = {}) {
        if (!token.uhs || !token.token) throw Error('Xbox sign-in is required')
        const response = await request(url, {
            headers: {
                'Accept-Language': 'en-US', Accept: 'application/json', 'Content-Type': 'application/json',
                'x-xbl-contract-version': version, Authorization: 'XBL3.0 x=' + token.uhs + ';' + token.token,
                ...headers,
            },
            redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store',
        })
        if (!response.ok) throw Error('Xbox request failed (HTTP ' + response.status + ')')
        return {data: response.status === 204 ? {} : await response.json() as unknown}
    }

    return createPlatformRouter({
        request,
        auth: new DeviceAuth(request),
        profile: {
            getCurrentProfile: token => xboxGet('https://profile.xboxlive.com/users/me/profile/settings?settings=GameDisplayName,GameDisplayPicRaw,Gamerscore,Gamertag', token, '3'),
            getFriendsList: token => xboxGet('https://peoplehub.xboxlive.com/users/me/people/social/decoration/preferredcolor,detail,multiplayersummary,presencedetail', token, '2'),
        },
        smartglass: {
            getConsolesList: token => xboxGet('https://xccs.xboxlive.com/lists/devices?queryCurrentDevice=false&includeStorageDevices=true', token, '4', {skillplatform: 'RemoteManagement'}),
        },
    })
}
