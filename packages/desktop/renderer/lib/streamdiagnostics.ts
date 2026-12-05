import type { StreamMetrics } from '../../../player/src/client/metrics'
import {validSessionBitrate} from './sessionquality'

export type DiagnosticSample = StreamMetrics & { elapsedSeconds: number }
export type DiagnosticRequest = {
    resolution: 720 | 1080
    bitrate: number
    trigger: 'start' | 'manual-reconnect' | 'automatic-reconnect' | 'quality-restart'
}

export function readDiagnosticRequest(input: unknown): DiagnosticRequest | undefined {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined
    const {resolution, bitrate, trigger} = input as Partial<DiagnosticRequest>
    if ((resolution !== 720 && resolution !== 1080) || !validSessionBitrate(bitrate)) return undefined
    if (trigger !== 'start' && trigger !== 'manual-reconnect' && trigger !== 'automatic-reconnect' && trigger !== 'quality-restart') return undefined
    return {resolution, bitrate, trigger}
}
export const startupFailureReasons = ['start-authorization','start-target','start-region','start-conflict','start-busy','start-unconfirmed','start-wake','start-wake-timeout'] as const
export const streamFailureReasons = ['media','transport','stats','heartbeat','server','xbox-no-client-connection','closed','keepalive',
    'console-timeout','console-streaming-disabled','console-authorization','session-status',
    'sdp-offer','sdp-exchange','sdp-answer','ice-exchange','ice-connect',...startupFailureReasons] as readonly string[]
export function sanitizeSample(metrics: StreamMetrics, elapsedSeconds: number): DiagnosticSample {
    const number = (value: number) => Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : 0
    return { elapsedSeconds: number(elapsedSeconds), width: number(metrics.width), height: number(metrics.height), fps: number(metrics.fps), bitrate: number(metrics.bitrate), jitter: number(metrics.jitter), loss: number(metrics.loss), rtt: number(metrics.rtt), ...(typeof metrics.statsFresh==='boolean'?{statsFresh:metrics.statsFresh,statsAgeMs:number(metrics.statsAgeMs??0)}:{}), ...(typeof metrics.peerState==='string'&&['new','connecting','connected','disconnected','failed','closed'].includes(metrics.peerState)?{peerState:metrics.peerState}:{}), ...(typeof metrics.iceState==='string'&&['new','checking','connected','completed','disconnected','failed','closed'].includes(metrics.iceState)?{iceState:metrics.iceState}:{}), ...(typeof metrics.signalingState==='string'&&['stable','have-local-offer','have-remote-offer','have-local-pranswer','have-remote-pranswer','closed'].includes(metrics.signalingState)?{signalingState:metrics.signalingState}:{}) }
}

export function summarizeDiagnostics(samples: DiagnosticSample[]) {
    const valid = samples.filter(sample => sample.width > 0 && sample.height > 0 && sample.statsFresh!==false)
    const round = (value: number) => Math.round(value * 100) / 100
    const mean = (values: number[]) => values.length ? round(values.reduce((sum,value) => sum + value,0) / values.length) : null
    const percentile = (values: number[], p: number) => values.length ? [...values].sort((a,b) => a-b)[Math.max(0,Math.ceil(values.length*p)-1)] : null
    const rtt = valid.map(sample => sample.rtt).filter(value => value > 0)
    const jitter = valid.map(sample => sample.jitter)
    const loss = valid.length > 1 ? Math.max(0,valid[valid.length-1].loss-valid[0].loss) : 0
    const rtt95 = percentile(rtt,0.95)
    const jitter95 = percentile(jitter,0.95)
    const quality = valid.length < 5 || rtt.length < 5 ? 'insufficient' : (rtt95 ?? 0) > 150 || (jitter95 ?? 0) > 30 ? 'poor' : (rtt95 ?? 0) > 80 || (jitter95 ?? 0) > 15 ? 'fair' : 'good'
    return { sampleCount:valid.length, averageFps:mean(valid.map(sample => sample.fps)), averageBitrate:mean(valid.map(sample => sample.bitrate).filter(value => value > 0)), rtt95, jitter95, packetsLostDuringWindow:loss, quality }
}

export function createDiagnosticReport(samples: DiagnosticSample[], type: 'cloud' | 'home', state: string, renderer: string, previousAttempts: Array<{state:string;reason:string;samples:DiagnosticSample[]}>=[], failureReason='',engine:'classic'|'v3'='v3') {
    const bounded=samples.slice(-300).map(s=>sanitizeSample(s,s.elapsedSeconds))
    const previous=previousAttempts.slice(-3).map(attempt=>({state:attempt.state,reason:attempt.reason,samples:attempt.samples.slice(-300).map(s=>sanitizeSample(s,s.elapsedSeconds))}))
    return { schema: 4, previousAttempts:previous, failureReason, summary: summarizeDiagnostics(bounded), engine, type, renderer: renderer === 'webgpu' ? 'webgpu' : 'video', state, units: { bitrate: 'Mbps', jitter: 'ms', rtt: 'ms', loss: 'cumulative packets' }, samples:bounded }
}
export function downloadDiagnostics(...args:Parameters<typeof createDiagnosticReport>){
    const report=createDiagnosticReport(...args)
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = report.engine==='classic'?'greenlight-classic-diagnostics.json':'greenlight-stream-diagnostics.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}
