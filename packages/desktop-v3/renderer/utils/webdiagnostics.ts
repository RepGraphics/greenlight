import {sanitizeSample,createDiagnosticReport,readDiagnosticRequest,streamFailureReasons,type DiagnosticRequest,type DiagnosticSample} from '../../../desktop/renderer/lib/streamdiagnostics'
import {appendGraphSample} from '../../../desktop/renderer/lib/networkgraph'
import type {StreamMetrics} from '../../../player/src/client/metrics'
import {readConnectionTimeline,type ConnectionEvent} from '../../../desktop/renderer/lib/connectiontimeline'
import {readAndroidConnectionRequests,type AndroidConnectionRequest} from '../../../desktop/renderer/lib/androidconnectiondiagnostics'

export type WebDiagnosticAttempt = {state:string;reason:string;samples:DiagnosticSample[];timeline?:ConnectionEvent[];request?:DiagnosticRequest;androidRequests?:AndroidConnectionRequest[]}

export function appendWebDiagnostic(samples:DiagnosticSample[],metrics:StreamMetrics,elapsedSeconds:number){
    if(!Number.isFinite(elapsedSeconds)||elapsedSeconds<0)return samples
    const clamp=(value:number,max:number)=>Number.isFinite(value)?Math.min(max,Math.max(0,value)):0
    const sample=sanitizeSample({
        width:clamp(metrics.width,16384),height:clamp(metrics.height,16384),
        fps:clamp(metrics.fps,1000),bitrate:clamp(metrics.bitrate,10000),
        jitter:clamp(metrics.jitter,60000),loss:clamp(metrics.loss,1e12),rtt:clamp(metrics.rtt,60000),
        statsFresh:metrics.statsFresh===true,statsAgeMs:clamp(metrics.statsAgeMs??0,86400000),
        peerState:metrics.peerState,iceState:metrics.iceState,signalingState:metrics.signalingState,
    },Math.min(86400,elapsedSeconds))
    return appendGraphSample(samples,sample)
}
const diagnosticStates=['Initializing','Connecting','Negotiated','Connected','Reconnecting','Error','Provisioning','Queued','Failed']
const safeState=(state:string)=>diagnosticStates.includes(state)?state:'Unknown'
const safeReason=(reason:string)=>streamFailureReasons.includes(reason)?reason:''

export function webDiagnosticReport(samples:DiagnosticSample[],type:'home'|'cloud',status:string,reason:string,previousAttempts:WebDiagnosticAttempt[]=[],timeline?:ConnectionEvent[],request?:DiagnosticRequest,androidRequests?:AndroidConnectionRequest[]){
    const previous=previousAttempts.slice(-3)
    const sanitized=previous.map(attempt=>({
        state:safeState(attempt.state),reason:safeReason(attempt.reason),samples:attempt.samples,
    }))
    const report=createDiagnosticReport(samples,type,safeState(status),'video',sanitized,safeReason(reason))
    const events = readConnectionTimeline(timeline)
    const currentRequest = readDiagnosticRequest(request)
    const connectionRequests = readAndroidConnectionRequests(androidRequests)
    return {
        ...report,
        ...(events.length ? {timeline:events} : {}),
        ...(currentRequest ? {request:currentRequest} : {}),
        ...(connectionRequests.length ? {androidRequests:connectionRequests} : {}),
        previousAttempts:report.previousAttempts.map((attempt,index)=>{
            const priorEvents=readConnectionTimeline(previous[index].timeline)
            const priorRequest=readDiagnosticRequest(previous[index].request)
            const priorAndroidRequests=readAndroidConnectionRequests(previous[index].androidRequests)
            return {...attempt,...(priorEvents.length?{timeline:priorEvents}:{}),...(priorRequest?{request:priorRequest}:{}),
                ...(priorAndroidRequests.length?{androidRequests:priorAndroidRequests}:{})}
        }),
    }
}
