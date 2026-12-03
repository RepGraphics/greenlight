import {useState} from 'react'
import {graphData,type GraphMetric} from '../../../desktop/renderer/lib/networkgraph'
import {summarizeDiagnostics,streamFailureReasons,type DiagnosticRequest,type DiagnosticSample} from '../../../desktop/renderer/lib/streamdiagnostics'
import {sessionBitrateLabel} from '../../../desktop/renderer/lib/sessionquality'
import {webDiagnosticReport,type WebDiagnosticAttempt} from '../utils/webdiagnostics'
import {saveWebFile} from '../utils/savefile'
import {saveDiagnosticReport} from '../utils/saveddiagnostics'
import type {ConnectionEvent} from '../../../desktop/renderer/lib/connectiontimeline'
import ConnectionTimeline from './connectiontimeline'
import AndroidConnectionRequests from './androidconnectionrequests'
import type {AndroidConnectionRequest} from '../../../desktop/renderer/lib/androidconnectiondiagnostics'

export function StreamDiagnosticGraph({samples,metric,label,unit,seconds}:{samples:DiagnosticSample[];metric:GraphMetric;label:string;unit:string;seconds:number}){
    const {max,segments,last}=graphData(samples,metric,seconds)
    return <div className="rounded border border-white/10 p-3 min-w-0">
        <div className="flex justify-between gap-2"><strong>{label}</strong><span>{last===undefined?'Unavailable':last.toFixed(1)+' '+unit}</span></div>
        <svg viewBox="0 0 240 80" className="w-full" role="img" aria-label={label+' history'}>
            <path d="M0 10H240 M0 42H240 M0 74H240" stroke="currentColor" opacity=".2" fill="none"/>
            {segments.map((points,index)=><polyline key={index} points={points} stroke="#9bf00b" strokeWidth="1.8" vectorEffect="non-scaling-stroke" fill="none"/>)}
        </svg>
        <p className="text-xs text-white/60">0–{max.toFixed(1)} {unit}</p>
    </div>
}
const display=(value:number|null,unit:string)=>value===null?'Unavailable':value.toFixed(1)+' '+unit
export default function StreamDiagnostics({samples,timeline,request,readAndroidRequests,type,status,reason,previousAttempts,recommendedCap,onApplyRecommendation,embedded=false}:{samples:DiagnosticSample[];timeline:ConnectionEvent[];request?:DiagnosticRequest;readAndroidRequests?:()=>AndroidConnectionRequest[]|undefined;type:'home'|'cloud';status:string;reason:string;previousAttempts:WebDiagnosticAttempt[];recommendedCap:number|null;onApplyRecommendation:()=>void;embedded?:boolean}){
    const [open,setOpen]=useState(false)
    const [seconds,setSeconds]=useState(60)
    const [feedback,setFeedback]=useState<{text:string;error?:boolean}>()
    const [exporting,setExporting]=useState(false)
    const summary=summarizeDiagnostics(samples)
    const visibleTimeline=timeline.length ? timeline : previousAttempts.at(-1)?.timeline ?? []
    const hasReport=Boolean(samples.length||timeline.length||previousAttempts.length||streamFailureReasons.includes(reason))
    const saveReport=async(destination:'file'|'activity')=>{
        setFeedback(undefined)
        if(destination==='file')setExporting(true)
        try{
            const report=webDiagnosticReport(samples,type,status,reason,previousAttempts,timeline,request,readAndroidRequests?.())
            if(destination==='file'){
                const result=await saveWebFile(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'greenlight-web-diagnostics.json')
                if(result==='saved')setFeedback({text:'Diagnostics report saved.'})
            }else{
                saveDiagnosticReport(report)
                setFeedback({text:'Report saved in Activity.'})
            }
        }catch{
            setFeedback({error:true,text:destination==='file'?'Couldn’t export diagnostics.':'Couldn’t save to Activity. You can export the report as a file.'})
        }finally{
            if(destination==='file')setExporting(false)
        }
    }
    const content=(open||embedded)&&<div className="mt-3 grid gap-3">
            <p className="text-sm text-white/60">The report includes elapsed connection steps and up to five minutes of local measurements. Connection quality estimates use latency and jitter.</p>
            <ConnectionTimeline events={visibleTimeline} previous={!timeline.length}/>
            <AndroidConnectionRequests requests={readAndroidRequests?.()}/>
            {previousAttempts.length>0&&<p className="text-sm text-white/60">The export includes {previousAttempts.length} previous connection {previousAttempts.length===1?'attempt':'attempts'}.</p>}
            {summary.sampleCount===0?<p className="text-sm">Connection measurements appear once the stream delivers video.</p>:<div className="grid grid-cols-2 gap-2 text-sm">
                <p>Connection estimate: <strong>{summary.quality}</strong></p>
                <p>Valid samples: {summary.sampleCount}</p>
                <p>Average FPS: {display(summary.averageFps,'fps')}</p>
                <p>Average bitrate: {display(summary.averageBitrate,'Mbps')}</p>
                <p>95th percentile latency: {display(summary.rtt95,'ms')}</p>
                <p>95th percentile jitter: {display(summary.jitter95,'ms')}</p>
            </div>}
            {recommendedCap!==null&&<div className="rounded border border-white/20 p-3">
                <p>Sustained latency or jitter detected. Consider a lower requested bitrate of {sessionBitrateLabel(recommendedCap,'Automatic')} on your next connection.</p>
                <p className="text-sm text-white/60 my-2">This ends the current session and sets the suggested cap for your next connection. Your capture stays available on the setup screen.</p>
                <button type="button" className="rounded border border-white/20 px-4 py-2" onClick={onApplyRecommendation}>End and use suggested cap</button>
            </div>}
            {summary.sampleCount>0&&<><label>Graph window <select className="bg-[#202020] rounded p-2" value={seconds} onChange={event=>setSeconds(Number(event.target.value))}>{[30,60,120,300].map(value=><option key={value} value={value}>{value} seconds</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
                <StreamDiagnosticGraph samples={samples} metric="rtt" label="Latency" unit="ms" seconds={seconds}/>
                <StreamDiagnosticGraph samples={samples} metric="jitter" label="Jitter" unit="ms" seconds={seconds}/>
                <StreamDiagnosticGraph samples={samples} metric="fps" label="Frame rate" unit="fps" seconds={seconds}/>
                <StreamDiagnosticGraph samples={samples} metric="bitrate" label="Bitrate" unit="Mbps" seconds={seconds}/>
            </div></>}
            <div className="v3-actions">
                <button type="button" className="v3-button v3-button-secondary" disabled={!hasReport||exporting} onClick={()=>void saveReport('file')}>Export diagnostics JSON</button>
                <button type="button" className="v3-button v3-button-secondary" disabled={!hasReport||exporting} onClick={()=>void saveReport('activity')}>Save to Activity</button>
            </div>
            {feedback&&<p role={feedback.error?'alert':'status'}>{feedback.text}</p>}
        </div>
    if(embedded)return <section className="my-3 rounded border border-white/10 p-3" aria-label="Connection history and diagnostics"><h3 className="font-semibold">Connection history and diagnostics</h3>{content}</section>
    return <details className="my-3 rounded border border-white/10 p-3" onToggle={event=>setOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold">Connection history and diagnostics</summary>
        {content}
    </details>
}
