import type xCloudPlayer from './player'
import {StatsPoller} from './statspoller'
import { MediaStallMonitor } from './mediastall'

export default class Stats {
    private _player: xCloudPlayer
    private _peerConnection:RTCPeerConnection
    private timer: ReturnType<typeof setInterval>
    private poller:StatsPoller<RTCStatsReport>
    private mediaMonitor = new MediaStallMonitor()
    mediaStalled = false
    lastStatsAt = 0
    lastVideoStatsAt = 0
    private lastReportTimestamp=0
    private lastVideoTimestamp=0
    private previous?: { id: string; bytes: number; time: number }
    _bitrate = 0
    _jitter = 0
    _packetsLost = 0

    _videoCodec:string = ''
    _audioCodec:string = ''

    _videoWidth:number = 0
    _videoHeight:number = 0
    _videoFps:number = 0
    _rtt:number = 0.0

    _remoteHost:string = ''
    _remotePort:number = 0
    _remoteIsLocal = false
    _remoteIsIpv6 = false
    _activeRemoteCandidate:string = ''

    constructor(player:xCloudPlayer) {
        this._player = player
        this._peerConnection = player._peerConnection

        this.poller=new StatsPoller(()=>this._peerConnection.getStats(),(stats,now)=>this.consume(stats,now))
        this.timer = setInterval(this.loop.bind(this), 1000)
    }

    destroy() { this.poller.dispose(); clearInterval(this.timer) }

    loop(){this.poller.tick()}

    resetVideoProgress(){this.mediaMonitor.reset();this.mediaStalled=false}

    private consume(stats:RTCStatsReport,now:number){
        const reports=Array.from(stats.values())
        const latest=reports.reduce((time,report)=>Number.isFinite(report.timestamp)?Math.max(time,report.timestamp):time,0)
        const video=reports.filter(report=>report.type==='inbound-rtp'&&report.kind==='video'&&
            Number.isFinite(report.timestamp)&&report.timestamp>this.lastVideoTimestamp)
        if(latest<=this.lastReportTimestamp&&!video.length)return

        this.lastReportTimestamp=Math.max(latest,this.lastReportTimestamp)
        this.lastStatsAt=now
        if(video.length){
            this.lastVideoTimestamp=video.reduce((time,report)=>Math.max(time,report.timestamp),this.lastVideoTimestamp)
            this.lastVideoStatsAt=now
        }
        this.mediaStalled=this.mediaMonitor.sample(now,video.map(report=>({id:report.id,bytes:report.bytesReceived,frames:report.framesDecoded})),
            this._peerConnection.connectionState==='connected'&&!document.hidden)

        const transport=reports.find(report=>report.type==='transport'&&report.selectedCandidatePairId)
        const selectedPair=transport?stats.get(transport.selectedCandidatePairId):reports.find(report=>report.type==='candidate-pair'&&report.nominated&&report.state==='succeeded')
        this._rtt=0;this._activeRemoteCandidate='';this._remoteHost='';this._remotePort=0;this._remoteIsLocal=false;this._remoteIsIpv6=false
        if(selectedPair?.type==='candidate-pair'){
            this.readCandidatePair(selectedPair)
            const remote=stats.get(selectedPair.remoteCandidateId)
            if(remote?.type==='remote-candidate')this.readRemoteCandidate(remote)
        }
        const audio=reports.find(report=>report.type==='inbound-rtp'&&report.kind==='audio')
        if(audio)this.readInboundRtp(audio)

        this._bitrate=0;this._videoWidth=0;this._videoHeight=0;this._videoFps=0;this._videoCodec='';this._jitter=0;this._packetsLost=0
        const current=video.find(report=>report.frameWidth>0&&report.frameHeight>0)??video[0]
        if(!current)return
        this.readInboundRtp(current)
        const codec=stats.get(current.codecId)
        if(codec?.mimeType)this._videoCodec=codec.mimeType
        const old=this.previous
        if(old&&old.id===current.id&&Number.isFinite(current.bytesReceived)&&current.timestamp>old.time&&current.bytesReceived>=old.bytes){
            this._bitrate=(current.bytesReceived-old.bytes)*8/(current.timestamp-old.time)/1000
        }
        this.previous=Number.isFinite(current.bytesReceived)&&current.bytesReceived>=0?{id:current.id,bytes:current.bytesReceived,time:current.timestamp}:undefined
        this._jitter=(current.jitter||0)*1000
        this._packetsLost=current.packetsLost||0
    }

    readInboundRtp(report:RTCInboundRtpStreamStats){
        if(report.kind === 'video' && report.codecId && report.packetsReceived !== undefined && report.packetsReceived > 0){

            if(report.codecId.includes('profile-level-id=4d')){
                this._videoCodec = 'H264 (High)'

            } else if(report.codecId.includes('profile-level-id=42e')) {
                this._videoCodec = 'H264 (Normal)'

            } else if(report.codecId.includes('profile-level-id=420')) {
                this._videoCodec = 'H264 (Low)'

            } else {
                this._videoCodec = 'Other ('+report.codecId+')'
            }

            if(report.frameWidth){ this._videoWidth = report.frameWidth }
            if(report.frameHeight){ this._videoHeight = report.frameHeight }
            if(typeof report.framesPerSecond==='number'){ this._videoFps = report.framesPerSecond }
            // report.jitter

        } else if(report.kind === 'audio' && report.codecId && report.packetsReceived !== undefined && report.packetsReceived > 0){
            this._audioCodec = report.codecId

            // report.jitter
        }
    }

    readCandidatePair(report){
        this._activeRemoteCandidate = report.remoteCandidateId
        this._rtt = Number.isFinite(report.currentRoundTripTime)?report.currentRoundTripTime:0
    }

    readRemoteCandidate(report){
        if(report.id !== this._activeRemoteCandidate || typeof report.address !== 'string') {return}

        if(this.isPrivateIP(report.address)){
            this._remoteIsLocal = true
        } else {
            this._remoteIsLocal = false
        }

        if(this.isIpv6(report.address)){
            this._remoteIsIpv6 = true
        } else {
            this._remoteIsIpv6 = false
        }

        this._remoteHost = report.address
        this._remotePort = report.port
    }

    isPrivateIP(ip) {
        const parts = ip.split('.')
        return parts[0] === '10' || (parts[0] === '172' && (parseInt(parts[1], 10) >= 16 && parseInt(parts[1], 10) <= 31)) || (parts[0] === '192' && parts[1] === '168')
    }

    isIpv6(ip) {
        const parts = ip.split(':')
        return parts.length > 3 ? true : false
    }
}
