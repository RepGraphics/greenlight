import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appendWebDiagnostic,webDiagnosticReport} from '../../../desktop-v3/renderer/utils/webdiagnostics'
import {parseDiagnostics} from '../../renderer/lib/diagnosticsimport'
import {graphData} from '../../renderer/lib/networkgraph'
import type {DiagnosticRequest,DiagnosticSample} from '../../renderer/lib/streamdiagnostics'
import {appendConnectionEvent,type ConnectionEvent} from '../../renderer/lib/connectiontimeline'

const metrics={width:1920,height:1080,fps:60,bitrate:12,jitter:4,loss:2,rtt:35,statsFresh:true,statsAgeMs:100,peerState:'connected',iceState:'completed',signalingState:'stable'}
test('web diagnostics retain at most 300 samples and five minutes of history',()=>{
    let samples:DiagnosticSample[]=[]
    for(let time=0;time<=400;time++)samples=appendWebDiagnostic(samples,metrics,time)
    assert.equal(samples.length,300)
    assert.equal(samples[0].elapsedSeconds,101)
    assert.equal(samples.at(-1)?.elapsedSeconds,400)
    samples=appendWebDiagnostic(samples,metrics,800)
    assert.equal(samples.length,1)
})
test('invalid clocks are ignored and a new elapsed clock resets the history',()=>{
    const samples=appendWebDiagnostic([],metrics,10)
    for(const elapsed of [-1,NaN,Infinity])assert.equal(appendWebDiagnostic(samples,metrics,elapsed),samples)
    assert.equal(appendWebDiagnostic(samples,metrics,0).length,1)
    assert.equal(appendWebDiagnostic(samples,metrics,0)[0].elapsedSeconds,0)
    assert.equal(appendWebDiagnostic(samples,{...metrics,fps:30},10)[0].fps,30)
})
test('diagnostics allowlist numerical data and connection states',()=>{
    const unsafe={...metrics,width:Infinity,bitrate:1e308,jitter:-2,peerState:'secret',iceState:'secret',signalingState:'secret',token:'secret',remoteAddress:'secret'}
    const samples=appendWebDiagnostic([],unsafe,0)
    assert.equal(samples[0].width,0)
    assert.equal(samples[0].bitrate,10000)
    assert.equal(samples[0].jitter,0)
    const report=webDiagnosticReport(samples,'home','secret','secret')
    assert.equal(report.state,'Unknown');assert.equal(report.failureReason,'')
    assert.equal(JSON.stringify(report).includes('secret'),false)
})
test('stale or unknown freshness creates graph gaps instead of valid measurements',()=>{
    let samples=appendWebDiagnostic([],metrics,0)
    samples=appendWebDiagnostic(samples,{...metrics,statsFresh:false},1)
    samples=appendWebDiagnostic(samples,{...metrics,statsFresh:undefined},2)
    samples=appendWebDiagnostic(samples,metrics,3)
    const graph=graphData(samples,'rtt',30)
    assert.equal(graph.segments.length,2)
    assert.equal(webDiagnosticReport(samples,'cloud','Connected','').summary.sampleCount,2)
})
test('web report round-trips through the desktop diagnostic importer',()=>{
    const samples=Array.from({length:6}).reduce<DiagnosticSample[]>((current,_,i)=>appendWebDiagnostic(current,metrics,i),[])
    const report=webDiagnosticReport(samples,'cloud','Error','transport')
    assert.equal(report.schema,4)
    assert.equal(report.summary.quality,'good')
    const parsed=parseDiagnostics(JSON.stringify(report))
    assert.equal(parsed.engine,'v3')
    assert.equal(parsed.type,'cloud')
    assert.equal(parsed.attempts[0].reason,'transport')
    assert.equal(parsed.attempts[0].samples.length,6)
})
test('a rejected startup produces an importable report before any metrics arrive',()=>{
    const report=webDiagnosticReport([],'home','Failed','start-busy')
    const parsed=parseDiagnostics(JSON.stringify(report))
    assert.deepEqual(parsed.attempts,[{state:'Failed',reason:'start-busy',samples:[]}])
})

test('connection timelines keep the first event, bound transitions, and ignore repeated and invalid events',()=>{
    let timeline=appendConnectionEvent([],'starting',0)
    assert.equal(appendConnectionEvent(timeline,'starting',1),timeline)
    assert.equal(appendConnectionEvent(timeline,'ice',Infinity),timeline)
    assert.equal(appendConnectionEvent(timeline,'ice',-1),timeline)
    for(let i=1;i<=40;i++)timeline=appendConnectionEvent(timeline,i%2?'connected':'reconnecting',i)
    assert.equal(timeline.length,24)
    assert.deepEqual(timeline[0],{stage:'starting',elapsedSeconds:0})
    assert.deepEqual(timeline.at(-1),{stage:'reconnecting',elapsedSeconds:40})
    assert.equal(appendConnectionEvent(timeline,'failed',39),timeline)
})

test('timelines round-trip current and previous attempts and retain only safe fields',()=>{
    const events=[
        {stage:'ice',elapsedSeconds:3,ip:'private-ip'},
        {stage:'starting',elapsedSeconds:0},
        {stage:'private-token',elapsedSeconds:1},
        {stage:'failed',elapsedSeconds:4},
        {stage:'video',elapsedSeconds:86401},
    ] as ConnectionEvent[]
    const report=webDiagnosticReport([],'home','Failed','start-unconfirmed',[
        {state:'Error',reason:'ice-connect',samples:[],timeline:events},
    ],events)
    const expected=[{stage:'starting',elapsedSeconds:0},{stage:'ice',elapsedSeconds:3},{stage:'failed',elapsedSeconds:4}]
    assert.equal(JSON.stringify(report).includes('private-'),false)
    assert.deepEqual(parseDiagnostics(JSON.stringify(report)).attempts.map(attempt=>attempt.timeline),[expected,expected])
    const imported=parseDiagnostics(JSON.stringify({...report,timeline:events}))
    assert.deepEqual(imported.attempts.at(-1)?.timeline,expected)
})
test('reconnect reports retain up to three failed attempts with sanitized history',()=>{
    const samples=Array.from({length:302},(_,elapsedSeconds)=>({...metrics,elapsedSeconds,peerState:'private-address'}))
    const report=webDiagnosticReport([],'home','Connected','',[
        {state:'Failed',reason:'start-unconfirmed',samples:[]},
        {state:'Error',reason:'xbox-no-client-connection',samples},
        {state:'private-status',reason:'private-reason',samples:[]},
        {state:'Error',reason:'ice-connect',samples:[]},
    ])

    assert.deepEqual(report.previousAttempts.map(({state,reason})=>[state,reason]),[
        ['Error','xbox-no-client-connection'],['Unknown',''],['Error','ice-connect'],
    ])
    assert.equal(report.previousAttempts[0].samples.length,300)
    assert.equal(report.previousAttempts[0].samples[0].elapsedSeconds,2)
    assert.equal(JSON.stringify(report).includes('private-'),false)
    const imported=parseDiagnostics(JSON.stringify(report))
    assert.equal(imported.attempts.at(-1)?.state,'Connected')
    assert.equal(imported.attempts[0].reason,'xbox-no-client-connection')
})

test('requested quality and restart trigger round-trip for each attempt without extra fields',()=>{
    const first={resolution:1080,bitrate:20480,trigger:'start',sessionId:'private-session'} as const
    const current={resolution:1080,bitrate:10240,trigger:'automatic-reconnect',token:'private-token'} as const
    const report=webDiagnosticReport([],'home','Connected','',[
        {state:'Error',reason:'transport',samples:[],request:first},
    ],undefined,current)
    const text=JSON.stringify(report)
    assert.equal(text.includes('private-'),false)
    assert.equal(report.schema,4)
    assert.deepEqual(parseDiagnostics(text).attempts.map(attempt=>attempt.request),[
        {resolution:1080,bitrate:20480,trigger:'start'},
        {resolution:1080,bitrate:10240,trigger:'automatic-reconnect'},
    ])
    assert.deepEqual(parseDiagnostics(JSON.stringify({...report,request:current})).attempts.at(-1)?.request,{
        resolution:1080,bitrate:10240,trigger:'automatic-reconnect',
    })
})

test('older reports and invalid requested quality metadata remain importable',()=>{
    for(const request of [undefined,null,[],{resolution:1440,bitrate:20480,trigger:'start'},
        {resolution:720,bitrate:1023,trigger:'start'},{resolution:720,bitrate:0,trigger:'private-trigger'}]){
        const report=webDiagnosticReport([],'home','Failed','start-busy',[],undefined,request as DiagnosticRequest)
        assert.equal('request' in report,false)
        assert.equal('request' in parseDiagnostics(JSON.stringify({...report,request})).attempts[0],false)
    }
    const automatic={resolution:720,bitrate:0,trigger:'quality-restart'} as const
    assert.deepEqual(webDiagnosticReport([],'cloud','Connecting','',[],undefined,automatic).request,automatic)
})
