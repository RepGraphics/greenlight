(() => {
    const region = 'https://uks.core.gssv-play-prodxhome.xboxlive.com'
    const session = '/v5/sessions/home/fixture-session'
    const attempts = []
    let awake = false
    let active
    let remote
    let handshake = false
    let failure = ''
    let buttonPressed = false
    let buttonReleased = false
    let stickMoved = false
    let stickReleased = false
    let online = true
    let offlineSessionRequests = 0
    let disconnectAcknowledgements = 0
    Object.defineProperty(navigator, 'onLine', {configurable: true, get: () => online})
    const setOnline = value => {
        online = value
        window.dispatchEvent(new Event(value ? 'online' : 'offline'))
    }
    const handshakeDeadlines = new Set()
    const schedule = window.setTimeout.bind(window)
    // Compress the old combined watchdog before ICE finishes. The peer
    // connection and keepalive timers have their normal deadlines.
    window.setTimeout = (callback, delay, ...args) => {
        if (attempts.length === 2 && active && (delay === 45000 || delay === 90000)) {
            const step = active.at(-1)
            handshakeDeadlines.add(step + ':' + delay)
            if (step !== 'ice-answer' && delay === 45000) return schedule(callback, 2400, ...args)
        }
        return schedule(callback, delay, ...args)
    }
    const delayAnswer = () => new Promise(resolve => schedule(resolve, 1500))
    const NativePeer = window.RTCPeerConnection
    // Keep the actual WebView peer and codecs but avoid public STUN in the emulator.
    window.RTCPeerConnection = class extends NativePeer {
        constructor(config) {
            super({...config, iceServers: []})
        }
    }

    const reply = (status, data) => ({status, body: data === undefined ? '' : JSON.stringify(data)})
    const check = (condition, description) => {
        if (!condition) throw Error(description)
    }
    const startPeer = async sdp => {
        const peer = new NativePeer()
        const candidates = []
        let messageChannel
        let disconnectId
        peer.onicecandidate = ({candidate}) => { if (candidate) candidates.push(candidate.toJSON()) }
        peer.ondatachannel = ({channel}) => {
            channel.binaryType = 'arraybuffer'
            if (channel.label === 'input') {
                channel.onmessage = ({data}) => {
                    const packet = new DataView(data)
                    const flags = packet.getUint16(0, true)
                    if (!(flags & 2)) return
                    // A gamepad report follows the fixed header and any video metadata reports.
                    const first = 14 + ((flags & 1) ? 1 + 28 * packet.getUint8(14) : 0)
                    const count = packet.getUint8(first)
                    for (let frame = first + 1; frame < first + 1 + count * 23; frame += 23) {
                        const a = (packet.getUint16(frame + 1, true) & 16) !== 0
                        const leftX = packet.getInt16(frame + 3, true)
                        buttonPressed ||= a
                        buttonReleased ||= buttonPressed && !a
                        stickMoved ||= leftX > 5000
                        stickReleased ||= stickMoved && leftX === 0
                    }
                }
                return
            }
            if (channel.label !== 'message') return
            messageChannel = channel
            channel.onmessage = ({data}) => {
                const message = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data))
                if (message.type === 'Handshake') {
                    channel.send(JSON.stringify({type: 'HandshakeAck'}))
                    handshake = true
                } else if (disconnectId && message.type === 'TransactionComplete' && message.id === disconnectId && message.content === '""') {
                    disconnectAcknowledgements++
                    disconnectId = undefined
                }
            }
        }
        const canvas = document.createElement('canvas')
        canvas.width = 320
        canvas.height = 180
        const context = canvas.getContext('2d')
        let frame = 0
        const paint = () => {
            context.fillStyle = frame++ % 2 ? '#167a61' : '#284a68'
            context.fillRect(0, 0, canvas.width, canvas.height)
        }
        paint()
        const stream = canvas.captureStream(10)
        const video = stream.getVideoTracks()[0]
        const timer = setInterval(paint, 100)
        remote = {
            peer, candidates,
            get canNotifyClientDisconnected() {
                return peer.connectionState === 'connected' && messageChannel?.readyState === 'open'
            },
            notifyClientDisconnected() {
                check(this.canNotifyClientDisconnected, 'Xbox must send the disconnect notice over an active peer')
                disconnectId = 'disconnect-' + attempts.length
                messageChannel.send(JSON.stringify({
                    type: 'TransactionStart', id: disconnectId,
                    target: '/streaming/sessionLifetimeManagement/serverInitiatedDisconnect',
                    content: JSON.stringify({reason: 'KickForNoClientConnection'}),
                }))
            },
            close() {
                clearInterval(timer)
                video.stop()
                peer.close()
            },
        }
        await peer.setRemoteDescription({type: 'offer', sdp})
        const transceiver = peer.getTransceivers().find(({receiver}) => receiver.track.kind === 'video')
        await transceiver.sender.replaceTrack(video)
        transceiver.direction = 'sendonly'
        await peer.setLocalDescription(await peer.createAnswer())
    }

    const route = async ({url, method, body, headers}) => {
        const target = new URL(url)
        const path = target.pathname
        const json = () => JSON.parse(body)
        const form = () => new URLSearchParams(body)
        switch (target.hostname + path) {
            case 'profile.xboxlive.com/users/me/profile/settings':
                return reply(200, {profileUsers:[{id:'1234', settings:[{id:'Gamertag', value:'Fixture Player'}]}]})
            case 'peoplehub.xboxlive.com/users/me/people/social/decoration/preferredcolor,detail,multiplayersummary,presencedetail':
                return reply(200, {people:[
                    {xuid:'1001', gamertag:'Online Fixture', presenceState:'Online', isFavorite:true},
                    {xuid:'1002', gamertag:'Offline Fixture', presenceState:'Offline'},
                ]})
            case 'titlehub.xboxlive.com/users/xuid(1234)/titles/titlehistory/decoration/image':
                return reply(200, {titles:[]})
            case 'achievements.xboxlive.com/users/xuid(1234)/history/titles':
                return reply(200, {titles:[
                    {titleId:'100', name:'Quiet Fixture', earnedAchievements:0, currentGamerscore:0, maxGamerscore:100},
                    {titleId:'200', name:'Zero-point Fixture', earnedAchievements:1, currentGamerscore:0, maxGamerscore:100},
                    {titleId:'300', name:'Unknown Fixture', currentGamerscore:0, maxGamerscore:100},
                ]})
            case 'achievements.xboxlive.com/users/xuid(1234)/achievements':
                return reply(200, {achievements:[
                    {id:'a', name:'Explorer', lockedDescription:'Find the silver key', progressState:'NotStarted'},
                    {id:'b', name:'Champion', description:'Win a match', progressState:'Achieved'},
                ]})
            case 'login.microsoftonline.com/consumers/oauth2/v2.0/devicecode':
                return reply(200, {
                    user_code: 'SAMPLE', device_code: 'fixture-code', interval: 1, expires_in: 30,
                    verification_uri: 'https://microsoft.com/devicelogin',
                })
            case 'login.microsoftonline.com/consumers/oauth2/v2.0/token':
                check(form().get('device_code') === 'fixture-code', 'device code exchange')
                return reply(200, {
                    access_token: 'fixture-access', refresh_token: 'fixture-refresh', id_token: 'fixture-id',
                    scope: 'xboxlive.signin', token_type: 'Bearer', expires_in: 3600, ext_expires_in: 3600,
                })
            case 'user.auth.xboxlive.com/user/authenticate':
                return reply(200, {Token: 'fixture-user'})
            case 'xsts.auth.xboxlive.com/xsts/authorize':
                return reply(200, {Token: 'fixture-xsts', DisplayClaims: {xui: [{uhs: '42', gtg: 'Fixture Player'}]}})
            case 'xhome.gssv-play-prod.xboxlive.com/v2/login/user':
                return reply(200, {gsToken: 'fixture-stream', market: 'GB',
                    offeringSettings: {regions: [{baseUri: region, isDefault: true}]}})
            case 'xgpuweb.gssv-play-prod.xboxlive.com/v2/login/user':
            case 'xgpuwebf2p.gssv-play-prod.xboxlive.com/v2/login/user':
                return reply(403)
            case 'xccs.xboxlive.com/lists/devices':
                if (attempts[0]?.at(-1) === 'wake') attempts[0].push('power-on')
                return reply(200, {result: [
                    {id: 'fixture-standby', name: 'Fixture Standby Xbox', powerState: awake ? 'On' : 'ConnectedStandby',
                        remoteManagementEnabled: true, consoleStreamingEnabled: true},
                    {id: 'fixture-awake', name: 'Fixture Awake Xbox', powerState: 'On',
                        remoteManagementEnabled: true, consoleStreamingEnabled: true},
                ]})
            case 'xccs.xboxlive.com/commands': {
                const command = json()
                check(method === 'POST' && command.command === 'WakeUp' && command.linkedXboxId === 'fixture-standby'
                    && !awake && !active, 'wake must target only the standby console before provisioning')
                awake = true
                attempts.push(['wake'])
                return reply(202)
            }
            case 'login.live.com/oauth20_token.srf':
                check(active?.at(-1) === 'ready' && method === 'POST'
                    && form().get('refresh_token') === 'fixture-refresh', 'transfer token exchange')
                active.push('transfer')
                return reply(200, {access_token: 'fixture-transfer'})
        }
        if (target.origin !== region) return reply(404)
        if (!online) {
            offlineSessionRequests++
            return reply(503)
        }
        check(headers.authorization === 'Bearer fixture-stream', 'stream authorization')
        switch (method + ' ' + path) {
            case 'POST /v5/sessions/home/play': {
                const resumed = attempts[0]?.at(-1) === 'stop'
                const expected = resumed ? 'fixture-awake' : 'fixture-standby'
                check(!active && (resumed || attempts[0]?.at(-1) === 'power-on') && json().serverId === expected,
                    'play must target the selected, powered-on console')
                active = resumed ? [] : attempts[0]
                if (resumed) attempts.push(active)
                active.push('play')
                return reply(202, {sessionPath: session})
            }
            case 'GET ' + session + '/state':
                if (active?.at(-1) === 'play') active.push('ready')
                if (active?.at(-1) === 'ready') return reply(200, {state: 'ReadyToConnect'})
                check(active?.at(-1) === 'connect', 'provisioning requires console transfer')
                active.push('provisioned')
                return reply(200, {state: 'Provisioned'})
            case 'POST ' + session + '/connect':
                check(active?.at(-1) === 'transfer' && json().userToken === 'fixture-transfer', 'console transfer authorization')
                active.push('connect')
                return reply(204)
            case 'POST ' + session + '/sdp': {
                const offer = json()
                check(active?.at(-1) === 'provisioned' && offer.messageType === 'offer'
                    && offer.sdp.includes('m=video ') && offer.sdp.includes('m=application '), 'WebView SDP offer')
                active.push('sdp')
                if (attempts.length === 1) return reply(503)
                await startPeer(offer.sdp)
                return reply(202)
            }
            case 'GET ' + session + '/sdp':
                check(remote && ['sdp', 'sdp-unavailable'].includes(active?.at(-1)), 'SDP answer requires an offer')
                if (active.at(-1) === 'sdp') {
                    active.push('sdp-unavailable')
                    return reply(503)
                }
                await delayAnswer()
                active.push('answer')
                return reply(200, {exchangeResponse: JSON.stringify({
                    type: 'answer',
                    sdp: remote.peer.localDescription.sdp.replace(/a=(?:candidate:[^\r\n]+|end-of-candidates)\r\n/g, ''),
                })})
            case 'POST ' + session + '/ice': {
                const candidates = json().candidate
                check(remote && active?.at(-1) === 'answer' && candidates.some(item => item.candidate), 'client ICE candidates')
                for (const candidate of candidates) await remote.peer.addIceCandidate(candidate)
                active.push('ice')
                return reply(202)
            }
            case 'GET ' + session + '/ice':
                check(remote && ['ice', 'ice-unavailable'].includes(active?.at(-1)), 'remote ICE candidates')
                if (active.at(-1) === 'ice') {
                    active.push('ice-unavailable')
                    return reply(502)
                }
                if (remote.peer.iceGatheringState !== 'complete') return reply(202)
                await delayAnswer()
                active.push('ice-answer')
                return reply(200, {exchangeResponse: JSON.stringify(remote.candidates)})
            case 'POST ' + session + '/keepalive':
                return reply(204)
            case 'DELETE ' + session:
                check(active?.at(-1) === (remote ? 'ice-answer' : 'sdp'), 'cleanup must end the active session')
                remote?.close()
                remote = undefined
                active.push('stop')
                active = undefined
                return reply(204)
            default:
                throw Error('unexpected stream request')
        }
    }

    const bridge = {
        onmessage: null,
        async postMessage(message) {
            const request = JSON.parse(message)
            if (request.cancel) return
            let result
            try {
                result = await route(request)
            } catch (error) {
                failure ||= error.message
                result = reply(500)
            }
            bridge.onmessage?.({data: JSON.stringify({id: request.id, ...result})})
        },
    }
    Object.defineProperty(window, 'greenlightXbox', {value: bridge, configurable: true})
    window.remotePlayFixture = {
        attempts,
        setOnline,
        notifyClientDisconnected() { remote.notifyClientDisconnected() },
        get canNotifyClientDisconnected() { return remote?.canNotifyClientDisconnected ?? false },
        get disconnectAcknowledgements() { return disconnectAcknowledgements },
        get offlineSessionRequests() { return offlineSessionRequests },
        get handshakeDeadlines() { return [...handshakeDeadlines] },
        get failure() { return failure },
        get handshake() { return handshake },
        get touchInputPassed() { return buttonPressed && buttonReleased && stickMoved && stickReleased },
    }
    return window.greenlightXbox === bridge
})()
