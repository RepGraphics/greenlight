import assert from 'node:assert/strict'
import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { createOnDeviceRouter } from '../src/ondevice.js'

const user = {
    token_type: 'Bearer', scope: 'xboxlive.signin', expires_in: 3600,
    ext_expires_in: 3600, access_token: 'fixture-access', refresh_token: 'fixture-refresh', id_token: 'fixture-id',
}
const region = 'https://uks.core.gssv-play-prod.xboxlive.com'
const code = {device_code: 'fixture-code', user_code: 'SAMPLE', interval: 1, expires_in: 30}

describe('On-device Xbox RPC', () => {
    it('signs in, discovers titles and provisions and ends both types of stream through the local transport', async function () {
        this.timeout(6000)
        const upstream: typeof fetch = async (input, init) => {
            const request = new Request(input, init)
            const {hostname, pathname} = new URL(request.url)
            const auth = request.headers.get('Authorization')
            switch (hostname + pathname) {
                case 'login.microsoftonline.com/consumers/oauth2/v2.0/devicecode':
                    assert.equal(request.method, 'POST')
                    assert.match(await request.text(), /scope=xboxlive.signin/)
                    return Response.json(code)
                case 'login.microsoftonline.com/consumers/oauth2/v2.0/token':
                    assert.equal(new URLSearchParams(await request.text()).get('device_code'), code.device_code)
                    return Response.json(user)
                case 'user.auth.xboxlive.com/user/authenticate':
                    assert.equal((await request.json()).Properties.RpsTicket, 'd=' + user.access_token)
                    return Response.json({Token: 'fixture-user'})
                case 'xsts.auth.xboxlive.com/xsts/authorize': {
                    const body = await request.json()
                    assert.deepEqual(body.Properties.UserTokens, ['fixture-user'])
                    return Response.json({Token: body.RelyingParty, DisplayClaims: {xui: [{uhs: '42'}]}})
                }
                case 'xhome.gssv-play-prod.xboxlive.com/v2/login/user':
                case 'xgpuwebf2p.gssv-play-prod.xboxlive.com/v2/login/user':
                    assert.equal((await request.json()).token, 'http://gssv.xboxlive.com/')
                    return Response.json({gsToken: 'fixture-stream', market: 'GB', offeringSettings: {regions: [{baseUri: region}]}})
                case 'xgpuweb.gssv-play-prod.xboxlive.com/v2/login/user':
                    return new Response(null, {status: 403})
                case 'xccs.xboxlive.com/lists/devices':
                    assert.equal(auth, 'XBL3.0 x=42;http://xboxlive.com')
                    return Response.json({result: [{id: 'console'}]})
                case 'login.live.com/oauth20_token.srf': {
                    const form = new URLSearchParams(await request.text())
                    assert.equal(form.get('refresh_token'), user.refresh_token)
                    assert.equal(form.get('scope'), 'service::http://Passport.NET/purpose::PURPOSE_XBOX_CLOUD_CONSOLE_TRANSFER_TOKEN')
                    return Response.json({access_token: 'fixture-transfer'})
                }
                case 'uks.core.gssv-play-prod.xboxlive.com/v5/sessions/home/fixture-session/state':
                    assert.equal(request.method, 'GET')
                    return Response.json({state: 'ReadyToConnect'})
                case 'uks.core.gssv-play-prod.xboxlive.com/v5/sessions/home/fixture-session/connect':
                    assert.equal(request.method, 'POST')
                    assert.equal(auth, 'Bearer fixture-stream')
                    assert.deepEqual(await request.json(), {userToken: 'fixture-transfer'})
                    return new Response(null, {status: 204})
                case 'weu.core.gssv-play-prod.xboxlive.com/v2/titles':
                    assert.equal(auth, 'Bearer fixture-stream')
                    return Response.json({results: [{titleId: 'game'}]})
                case 'uks.core.gssv-play-prod.xboxlive.com/v5/sessions/home/play':
                case 'uks.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/play': {
                    assert.equal(auth, 'Bearer fixture-stream')
                    const body = await request.json()
                    assert.equal(body.serverId || body.titleId, pathname.includes('home') ? 'console' : 'game')
                    return Response.json({sessionPath: pathname.replace('play', 'fixture-session')})
                }
                case 'uks.core.gssv-play-prod.xboxlive.com/v5/sessions/home/fixture-session':
                case 'uks.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/fixture-session':
                    assert.equal(request.method, 'DELETE')
                    return new Response(null, {status: 204})
                default:
                    assert.fail('Unexpected upstream route: ' + hostname + pathname)
            }
        }
        const router = createOnDeviceRouter(upstream)
        const response = await fetchRequestHandler({
            req: new Request('https://appassets.androidplatform.net/trpc/auth_msal_start?batch=1', {
                method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}',
            }),
            endpoint: '/trpc', allowMethodOverride: true, router,
        })
        assert.equal(response.status, 200)
        assert.deepEqual(await response.json(), [{result: {data: code}}])
        const caller = router.createCaller({})
        assert.deepEqual(await caller.auth_msal_verify(code.device_code), user)
        const webToken = await caller.auth_get_webtoken(user)
        const streaming = await caller.auth_get_streamingtokens(user)
        assert.deepEqual(await caller.smartglass_consoles_list({uhs: '42', token: webToken.data.Token}), {data: {result: [{id: 'console'}]}})

        for (const type of ['home', 'cloud'] as const) {
            const data = type === 'home' ? streaming.xHomeToken.data : streaming.xCloudToken?.data
            assert.ok(data)
            const token = {token: data.gsToken, market: data.market, language: 'en-gb'}
            if (type === 'cloud') assert.deepEqual((await caller.gamepass_get_titles(token)).data, {results: [{titleId: 'game'}]})
            const xCloudStreamConfig = {id: type === 'home' ? 'console' : 'game', type, host: region, resolution: 720 as const, language: 'en-gb'}
            const provisioned = await caller.streaming_start_stream({token, xCloudStreamConfig})
            assert.ok('sessionPath' in provisioned)
            const session = {token, xCloudStreamConfig, sessionPath: provisioned.sessionPath}
            if (type === 'home') {
                assert.deepEqual(await caller.streaming_get_status(session), {state: 'ReadyToConnect'})
                assert.deepEqual(await caller.streaming_send_msal_token({...session, refreshToken: user.refresh_token}), {status: 204})
            }
            assert.deepEqual(await caller.streaming_stop_stream(session), {status: 204})
        }
    })

    it('wakes only a discovered Xbox with remote management enabled and skips an already-on Xbox', async () => {
        let commands = 0
        const caller = createOnDeviceRouter(async (input, init) => {
            const request = new Request(input, init)
            assert.equal(request.headers.get('authorization'), 'XBL3.0 x=42;fixture-token')
            assert.equal(request.headers.get('skillplatform'), 'RemoteManagement')
            if (request.url.startsWith('https://xccs.xboxlive.com/lists/devices?')) {
                return Response.json({result: [
                    {id: 'standby', remoteManagementEnabled: true, powerState: 'ConnectedStandby'},
                    {id: 'on', remoteManagementEnabled: true, powerState: 'On'},
                    {id: 'disabled', remoteManagementEnabled: false},
                ]})
            }
            assert.equal(request.url, 'https://xccs.xboxlive.com/commands')
            assert.equal(request.method, 'POST')
            const {sessionId, ...command} = await request.json()
            assert.match(sessionId, /^[0-9a-f-]{36}$/)
            assert.deepEqual(command, {
                destination: 'Xbox', type: 'Power', command: 'WakeUp', sourceId: 'com.microsoft.smartglass',
                parameters: [], linkedXboxId: 'standby',
            })
            commands++
            return new Response(null, {status: 202})
        }).createCaller({})
        const token = {uhs: '42', token: 'fixture-token'}
        assert.equal(await caller.smartglass_wake_console({token, id: 'standby'}), 'sent')
        assert.equal(await caller.smartglass_wake_console({token, id: 'on'}), 'already-on')
        assert.equal(await caller.smartglass_wake_console({token, id: 'disabled'}), 'unavailable')
        assert.equal(await caller.smartglass_wake_console({token, id: 'missing'}), 'unavailable')
        assert.equal(commands, 1)
    })

    it('cancels local device-code polling when the renderer aborts the RPC', async () => {
        let calls = 0
        const router = createOnDeviceRouter(async () => {
            calls++
            return Response.json(code)
        })
        await router.createCaller({}).auth_msal_start()
        const controller = new AbortController()
        const response = fetchRequestHandler({
            req: new Request('https://appassets.androidplatform.net/trpc/auth_msal_verify', {
                method: 'POST', headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(code.device_code), signal: controller.signal,
            }),
            endpoint: '/trpc', allowMethodOverride: true, router,
        })
        controller.abort()
        assert.ok(!(await response).ok)
        assert.equal(calls, 1)
        await assert.rejects(router.createCaller({}).auth_msal_verify(code.device_code))
    })
})

describe('Xbox achievement history', () => {
    it('uses Xbox pagination and omits locked secret details', async () => {
        const requests: Request[] = []
        const caller = createOnDeviceRouter(async (input, init) => {
            const request = new Request(input, init)
            requests.push(request)
            const url = new URL(request.url)
            assert.equal(request.headers.get('authorization'), 'XBL3.0 x=42;fixture-token')
            if (url.hostname === 'titlehub.xboxlive.com') {
                assert.equal(url.pathname, '/users/xuid(1234567890123456)/titles/titlehistory/decoration/image')
                return Response.json({titles: [{
                    titleId: 1234,
                    images: [{type: 'Tile', url: 'https://store-images.microsoft.com/image/example'}],
                }]})
            }
            assert.equal(url.hostname, 'achievements.xboxlive.com')
            assert.equal(url.searchParams.get('maxItems'), '50')
            if (url.pathname.endsWith('/history/titles')) {
                assert.equal(url.searchParams.get('continuationToken'), 'cursor+&/')
                return Response.json({
                    titles: [{titleId: 1234, name: 'Fixture game', earnedAchievements: 2}],
                    pagingInfo: {continuationToken: 'next'},
                })
            }
            assert.equal(url.searchParams.get('titleid'), '1234')
            return Response.json({achievements: [
                {id: 'locked', name: 'Secret title', isSecret: true, progressState: 'NotStarted', lockedDescription: 'Spoiler', rewards: [{type: 'Gamerscore', value: '10'}]},
                {id: 'earned', name: 'Unlocked title', isSecret: true, progressState: 'Achieved', description: 'Earned detail', rewards: [{type: 'Gamerscore', value: '20'}]},
            ]})
        }).createCaller({})
        const account = {xuid: '1234567890123456', token: {uhs: '42', token: 'fixture-token'}}
        const games = await caller.achievements_get_games({...account, continuationToken: 'cursor+&/'})
        assert.equal(games.next, 'next')
        assert.equal(games.items[0].titleId, '1234')
        assert.deepEqual(await caller.achievements_get_artwork(account), [{
            titleId: '1234', urls: ['https://store-images.microsoft.com/image/example'],
        }])
        const details = await caller.achievements_get_title({...account, titleId: '1234'})
        assert.deepEqual(details.items.map(item => [item.name, item.unlocked, item.gamerscore]), [
            ['Secret achievement', false, undefined], ['Unlocked title', true, 20],
        ])
        assert.ok(!JSON.stringify(details).includes('Spoiler'))
        await assert.rejects(caller.achievements_get_games({...account, xuid: '../'}))
        await assert.rejects(caller.achievements_get_title({...account, titleId: '1&maxItems=1000'}))
        assert.equal(requests.length, 3)
    })
})
