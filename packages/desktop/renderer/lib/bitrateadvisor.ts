import { summarizeDiagnostics } from './streamdiagnostics'
import type { DiagnosticSample } from './streamdiagnostics'

// Conservative advice only: the receiver cannot set the remote sender's
// encoding parameters. Apply a cap on the next SDP negotiation.
export function recommendLowerBitrate(samples: DiagnosticSample[], configuredCap: number): number | null {
    if(samples.at(-1)?.statsFresh===false)return null
    const recent = samples.slice(-20).filter(sample=>sample.statsFresh!==false&&[sample.elapsedSeconds,sample.width,sample.height,sample.rtt,sample.bitrate,sample.jitter].every(Number.isFinite)&&sample.elapsedSeconds>=0&&sample.jitter>=0&&sample.width>0&&sample.height>0&&sample.rtt>0&&sample.bitrate>0)
    if(recent.length<15 || recent[recent.length-1].elapsedSeconds-recent[0].elapsedSeconds<12 || recent[recent.length-1].elapsedSeconds-recent[0].elapsedSeconds>30 || recent.some((sample,index)=>index>0&&(sample.elapsedSeconds<=recent[index-1].elapsedSeconds||sample.elapsedSeconds-recent[index-1].elapsedSeconds>3))) return null
    const firstWindow = recent.slice(0,Math.floor(recent.length/2))
    const secondWindow = recent.slice(Math.floor(recent.length/2))
    // With at most ten samples per half, p95 is effectively the maximum.
    // Require repeated poor readings in both halves, not isolated spikes.
    const sustained = (window:DiagnosticSample[]) => window.filter(sample=>sample.rtt>150||sample.jitter>30).length >= Math.ceil(window.length*0.6)
    if(!sustained(firstWindow)||!sustained(secondWindow)) return null
    const first = summarizeDiagnostics(firstWindow)
    const second = summarizeDiagnostics(secondWindow)
    if(first.quality!=='poor'||second.quality!=='poor') return null
    const observed = Math.min(first.averageBitrate??0,second.averageBitrate??0)*1000
    const cap = Number.isFinite(configuredCap)&&configuredCap>0?configuredCap:40960
    const target = Math.min(observed*0.75,cap*0.75)
    return [20480,15360,10240,8192,6144,4096,2048].find(value=>value<=target)??null
}

// Only lower quality during a recovery that would already restart the session.
// Frozen statistics and server/heartbeat failures are not congestion evidence.
export function recoveryBitrate(samples:DiagnosticSample[],cap:number,reason:string,enabled:boolean):number|null {
    if(!enabled||!['media','transport'].includes(reason))return null
    const fresh=samples.filter(s=>s.statsFresh!==false)
    const last=fresh[fresh.length-1]
    const end=samples[samples.length-1]
    if(!last||!end||!Number.isFinite(end.elapsedSeconds)||!Number.isFinite(last.elapsedSeconds)||end.elapsedSeconds<last.elapsedSeconds||end.elapsedSeconds-last.elapsedSeconds>20)return null
    return recommendLowerBitrate(fresh,cap)
}
