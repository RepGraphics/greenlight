import {useEffect,useState} from 'react'
import Head from 'next/head'
import {Activity, Download, FileJson, History} from 'lucide-react'
import {clearSessionHistory,exportHistory,filterHistory,historyTotals,readSessionHistory,type SessionRecord} from '../../../desktop/renderer/lib/sessionhistory'
import {compareDiagnostics} from '../../../desktop/renderer/lib/diagnosticscompare'
import {diagnosticFileLimit,parseDiagnostics} from '../../../desktop/renderer/lib/diagnosticsimport'
import {summarizeDiagnostics} from '../../../desktop/renderer/lib/streamdiagnostics'
import DashboardLayout from '../components/dashboardlayout'
import {StreamDiagnosticGraph} from '../components/streamdiagnostics'
import ConnectionTimeline from '../components/connectiontimeline'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'

const secondary='v3-button v3-button-secondary'
const modes={home:'Remote Play',cloud:'Cloud Gaming',unknown:'Unknown mode'}
const outcomes={ended:'Ended',failed:'Failed',interrupted:'Interrupted'}
const metrics={averageFps:'Frame rate',averageBitrate:'Bitrate',rtt95:'Latency (95th percentile)',jitter95:'Jitter (95th percentile)'}
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
const duration=(seconds:number)=>{
    const hours=Math.floor(seconds/3600)
    const minutes=Math.floor(seconds%3600/60)
    return hours?hours+'h '+minutes+'m':minutes?minutes+'m '+Math.floor(seconds%60)+'s':Math.floor(seconds)+'s'
}
const qualityLabel=(quality:string)=>quality==='insufficient'?'Insufficient data':quality.charAt(0).toUpperCase()+quality.slice(1)
const measurement=(value:number|null,unit:string)=>value===null?'—':value+' '+unit

function SessionHistory(){
    const {preferences,savePreferences,storageAvailable}=useStreamPreferences()
    const [records,setRecords]=useState<SessionRecord[]|null>(null)
    const [mode,setMode]=useState('all')
    const [outcome,setOutcome]=useState('all')
    const [confirmClear,setConfirmClear]=useState(false)
    const [clearError,setClearError]=useState(false)
    useEffect(()=>{setRecords(readSessionHistory())},[])
    const visible=filterHistory(records??[],mode,'all',outcome)
    const totals=historyTotals(visible)
    const clear=()=>{
        setConfirmClear(false)
        const removed=clearSessionHistory()
        setClearError(!removed)
        if(removed)setRecords([])
    }

    return <div className="v3-activity-stack">
        <section className="v3-panel v3-settings-panel">
            <div className="v3-activity-heading">
                <div><h2>Session history</h2><p>Keep the latest 100 sessions on this device. Entries contain timing, mode, outcome and connection metrics.</p></div>
                <label className="v3-history-toggle"><input className="v3-switch" type="checkbox" role="switch" checked={preferences.recordSessionHistory} onChange={event=>savePreferences({...preferences,recordSessionHistory:event.target.checked})}/> Record session history</label>
            </div>
            {!storageAvailable&&<p role="alert">StreamCloud couldn’t save this setting.</p>}
            {records&&records.length>0&&<>
                <div className="v3-activity-controls">
                    <div className="v3-setting"><label htmlFor="history-mode">Mode</label><select id="history-mode" className="v3-field" value={mode} onChange={event=>setMode(event.target.value)}><option value="all">All modes</option><option value="home">Remote Play</option><option value="cloud">Cloud Gaming</option></select></div>
                    <div className="v3-setting"><label htmlFor="history-outcome">Outcome</label><select id="history-outcome" className="v3-field" value={outcome} onChange={event=>setOutcome(event.target.value)}><option value="all">All outcomes</option>{Object.entries(outcomes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
                    <div className="v3-actions">
                        <button type="button" className={secondary} disabled={!visible.length} onClick={()=>exportHistory(visible)}><Download size={16} aria-hidden="true"/> Export CSV</button>
                        <button type="button" className={secondary} onClick={()=>{setClearError(false);setConfirmClear(true)}}>Clear history</button>
                    </div>
                </div>
                {confirmClear&&<div className="v3-notice v3-activity-confirm">
                    <p role="alert">Clear all session history on this device?</p>
                    <div className="v3-actions"><button type="button" className={secondary} onClick={()=>setConfirmClear(false)}>Cancel</button><button type="button" className={secondary} onClick={clear}>Clear all entries</button></div>
                </div>}
                {clearError&&<p role="alert">StreamCloud couldn’t clear the session history.</p>}
            </>}
        </section>
        {records===null?<p role="status" className="v3-muted">Loading session history…</p>:records.length===0?<section className="v3-panel v3-empty">
            <History size={30} aria-hidden="true"/><h2>No sessions recorded</h2>
            <p>{preferences.recordSessionHistory?'Completed and failed stream attempts will appear here.':'Turn on session history to track Remote Play and Cloud Gaming.'}</p>
        </section>:<section className="v3-panel v3-settings-panel" aria-label="Recorded sessions">
            <dl className="v3-activity-metrics">
                <div><dt>Sessions shown</dt><dd>{totals.count}</dd></div>
                <div><dt>Time connected</dt><dd>{duration(totals.durationSeconds)}</dd></div>
                <div><dt>Failed</dt><dd>{totals.failed}</dd></div>
            </dl>
            {!visible.length?<p className="v3-muted">No sessions match these filters.</p>:<div className="v3-activity-table" tabIndex={0} aria-label="Session results">
                <table>
                    <thead><tr>{['Started','Mode','Outcome','Connected','Average FPS','Latency p95','Quality'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
                    <tbody>{visible.map((session,index)=><tr key={session.startedAt+'-'+index}>
                        <td><time dateTime={new Date(session.startedAt).toISOString()}>{dateFormat.format(session.startedAt)}</time></td>
                        <td>{modes[session.type]}</td>
                        <td><span className="v3-history-outcome" data-outcome={session.outcome}>{outcomes[session.outcome]}</span></td>
                        <td>{duration(session.durationSeconds)}</td>
                        <td>{session.averageFps??'—'}</td>
                        <td>{measurement(session.rtt95,'ms')}</td>
                        <td>{qualityLabel(session.quality)}</td>
                    </tr>)}</tbody>
                </table>
            </div>}
        </section>}
    </div>
}

function DiagnosticReports(){
    const [report,setReport]=useState<ReturnType<typeof parseDiagnostics>|null>(null)
    const [attemptIndex,setAttemptIndex]=useState(0)
    const [baselineIndex,setBaselineIndex]=useState<number|null>(null)
    const [loading,setLoading]=useState(false)
    const [loadError,setLoadError]=useState('')
    const attempt=report?.attempts[attemptIndex]
    const baseline=baselineIndex===null?undefined:report?.attempts[baselineIndex]
    const comparison=attempt&&baseline?compareDiagnostics(baseline.samples,attempt.samples):null
    const summary=attempt?summarizeDiagnostics(attempt.samples):null
    const openReport=async(file:File)=>{
        setLoadError('')
        if(file.size>diagnosticFileLimit){setLoadError('Choose a StreamCloud diagnostics JSON file under 2 MiB.');return}
        setLoading(true)
        try{
            const imported=parseDiagnostics(await file.text())
            setAttemptIndex(imported.attempts.length-1)
            setBaselineIndex(null)
            setReport(imported)
        }catch{
            setLoadError('StreamCloud couldn’t open this report. Choose a diagnostics JSON export from StreamCloud.')
        }finally{setLoading(false)}
    }

    return <div className="v3-activity-stack">
        <section className="v3-panel v3-settings-panel">
            <h2><FileJson size={21} aria-hidden="true"/> Diagnostics reports</h2>
            <p className="v3-muted">Open a Classic or V3 diagnostics export to review connection measurements and compare attempts. StreamCloud reads the file on this device.</p>
            <div className="v3-activity-controls">
                <label className="v3-setting">Diagnostics JSON <input className="v3-field v3-input-file" type="file" accept=".json,application/json" disabled={loading} onChange={event=>{
                    const file=event.currentTarget.files?.[0]
                    event.currentTarget.value=''
                    if(file)void openReport(file)
                }}/></label>
                {report&&<button type="button" className={secondary} disabled={loading} onClick={()=>{setReport(null);setLoadError('')}}>Close report</button>}
            </div>
            {loading&&<p role="status">Opening diagnostics report…</p>}
            {loadError&&<p role="alert">{loadError}</p>}
        </section>
        {report&&attempt&&summary&&<section className="v3-panel v3-settings-panel" aria-label="Connection report">
            <div className="v3-activity-heading">
                <div><h2>Connection report</h2><p>{report.type==='home'||report.type==='cloud'?modes[report.type]:modes.unknown} · {report.engine==='v3'?'V3':'Classic'} · {report.renderer==='webgpu'?'WebGPU':'Video'}</p></div>
                <div className="v3-activity-controls">
                    <div className="v3-setting"><label htmlFor="diag-attempt">Attempt</label><select id="diag-attempt" className="v3-field" value={attemptIndex} onChange={event=>{
                        const index=Number(event.target.value)
                        setAttemptIndex(index)
                        if(baselineIndex===index)setBaselineIndex(null)
                    }}>{report.attempts.map((item,index)=><option key={index} value={index}>Attempt {index+1} · {item.state}</option>)}</select></div>
                    {report.attempts.length>1&&<div className="v3-setting"><label htmlFor="diag-baseline">Compare with</label><select id="diag-baseline" className="v3-field" value={baselineIndex??''} onChange={event=>setBaselineIndex(event.target.value===''?null:Number(event.target.value))}>
                        <option value="">Select an attempt</option>{report.attempts.map((item,index)=>index===attemptIndex?null:<option key={index} value={index}>Attempt {index+1} · {item.state}</option>)}
                    </select></div>}
                </div>
            </div>
            {attempt.reason&&<p className="v3-muted">Failure reason <code>{attempt.reason}</code></p>}
            {attempt.timeline&&<ConnectionTimeline events={attempt.timeline}/>}
            <dl className="v3-activity-metrics">
                <div><dt>Connection quality</dt><dd>{qualityLabel(summary.quality)}</dd></div>
                <div><dt>Valid samples</dt><dd>{summary.sampleCount} / {attempt.samples.length}</dd></div>
                <div><dt>Packets lost</dt><dd>{summary.packetsLostDuringWindow}</dd></div>
            </dl>
            {attempt.samples.length>0?<div className="v3-activity-graphs">
                <StreamDiagnosticGraph samples={attempt.samples} metric="rtt" label="Latency" unit="ms" seconds={300}/>
                <StreamDiagnosticGraph samples={attempt.samples} metric="jitter" label="Jitter" unit="ms" seconds={300}/>
                <StreamDiagnosticGraph samples={attempt.samples} metric="fps" label="Frame rate" unit="fps" seconds={300}/>
                <StreamDiagnosticGraph samples={attempt.samples} metric="bitrate" label="Bitrate" unit="Mbps" seconds={300}/>
            </div>:<p className="v3-muted">This attempt has no connection samples.</p>}
            {comparison&&<div className="v3-activity-table" tabIndex={0} aria-label="Attempt comparison">
                <table>
                    <thead><tr>{['Metric','Baseline','Selected','Change'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
                    <tbody>{comparison.metrics.map(metric=><tr key={metric.key}>
                        <th scope="row">{metrics[metric.key as keyof typeof metrics]}</th>
                        <td>{measurement(metric.before,metric.unit)}</td>
                        <td>{measurement(metric.after,metric.unit)}</td>
                        <td>{metric.delta!==null&&metric.delta>0?'+':''}{measurement(metric.delta,metric.unit)}</td>
                    </tr>)}</tbody>
                </table>
            </div>}
        </section>}
    </div>
}

export default function ActivityPage(){
    const [view,setView]=useState<'history'|'reports'>('history')
    return <DashboardLayout>
        <Head><title>Activity · StreamCloud V3</title></Head>
        <header className="v3-page-header"><div><h1>Activity</h1><p>Review streaming sessions and connection reports.</p></div></header>
        <div className="v3-collections" role="group" aria-label="Activity view">
            <button type="button" aria-pressed={view==='history'} onClick={()=>setView('history')}><Activity size={17} aria-hidden="true"/> Session history</button>
            <button type="button" aria-pressed={view==='reports'} onClick={()=>setView('reports')}><FileJson size={17} aria-hidden="true"/> Diagnostics reports</button>
        </div>
        <div hidden={view!=='history'}><SessionHistory/></div>
        <div hidden={view!=='reports'}><DiagnosticReports/></div>
    </DashboardLayout>
}
