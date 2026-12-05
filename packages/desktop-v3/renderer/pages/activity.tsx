import {useEffect,useState} from 'react'
import Head from 'next/head'
import {Activity, Download, FileJson, FolderOpen, History} from 'lucide-react'
import {clearSessionHistory,filterHistory,historyCsv,historyTotals,readSessionHistory,type SessionRecord} from '../../../desktop/renderer/lib/sessionhistory'
import {compareDiagnostics} from '../../../desktop/renderer/lib/diagnosticscompare'
import {diagnosticFileLimit,parseDiagnostics} from '../../../desktop/renderer/lib/diagnosticsimport'
import {sessionBitrateLabel} from '../../../desktop/renderer/lib/sessionquality'
import {summarizeDiagnostics,type DiagnosticRequest} from '../../../desktop/renderer/lib/streamdiagnostics'
import DashboardLayout from '../components/dashboardlayout'
import {StreamDiagnosticGraph} from '../components/streamdiagnostics'
import ConnectionTimeline from '../components/connectiontimeline'
import AndroidConnectionRequests from '../components/androidconnectionrequests'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import {readSavedDiagnostics,removeSavedDiagnostic,savedDiagnosticLimit} from '../utils/saveddiagnostics'
import {saveWebFile} from '../utils/savefile'

const secondary='v3-button v3-button-secondary'
const modes={home:'Remote Play',cloud:'Cloud Gaming',unknown:'Unknown mode'}
const outcomes={ended:'Ended',failed:'Failed',interrupted:'Interrupted'}
const metrics={averageFps:'Frame rate',averageBitrate:'Bitrate',rtt95:'Latency (95th percentile)',jitter95:'Jitter (95th percentile)'}
const triggerLabels={start:'Stream start','manual-reconnect':'Manual reconnect','automatic-reconnect':'Automatic reconnect','quality-restart':'Quality change'}
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
const duration=(seconds:number)=>{
    const hours=Math.floor(seconds/3600)
    const minutes=Math.floor(seconds%3600/60)
    return hours?hours+'h '+minutes+'m':minutes?minutes+'m '+Math.floor(seconds%60)+'s':Math.floor(seconds)+'s'
}
const qualityLabel=(quality:string)=>quality==='insufficient'?'Insufficient data':quality.charAt(0).toUpperCase()+quality.slice(1)
const measurement=(value:number|null,unit:string)=>value===null?'—':value+' '+unit
const requestedVideo=(request?:DiagnosticRequest)=>request?`${request.resolution}p · ${sessionBitrateLabel(request.bitrate,'Automatic')}`:'—'
const historyMetrics = [
    {label: 'Connected', value: (session: SessionRecord) => duration(session.durationSeconds)},
    {label: 'Average FPS', value: (session: SessionRecord) => session.averageFps ?? '—'},
    {label: 'Latency p95', value: (session: SessionRecord) => measurement(session.rtt95, 'ms')},
    {label: 'Quality', value: (session: SessionRecord) => qualityLabel(session.quality)},
]
type DiagnosticsReport=ReturnType<typeof parseDiagnostics>
type DiagnosticsFile={name:string;report:DiagnosticsReport}
type ReportSource='report'|'baseline'
const reportDescription=(report:DiagnosticsReport)=>{
    const mode=report.type==='home'||report.type==='cloud'?modes[report.type]:modes.unknown
    return `${mode} · ${report.engine==='v3'?'V3':'Classic'} · ${report.renderer==='webgpu'?'WebGPU':'Video'}`
}

function SessionHistory(){
    const {preferences,savePreferences,storageAvailable}=useStreamPreferences()
    const [records,setRecords]=useState<SessionRecord[]|null>(null)
    const [mode,setMode]=useState('all')
    const [outcome,setOutcome]=useState('all')
    const [period,setPeriod]=useState({days:0,since:0})
    const [confirmClear,setConfirmClear]=useState(false)
    const [clearError,setClearError]=useState(false)
    const [exporting,setExporting]=useState(false)
    const [exportResult,setExportResult]=useState<'saved'|'failed'>()
    useEffect(()=>{setRecords(readSessionHistory())},[])
    const visible=filterHistory(records??[],mode,'all',outcome,period.since)
    const totals=historyTotals(visible)
    const exportSessions=async()=>{
        setExporting(true)
        setExportResult(undefined)
        try{
            const result=await saveWebFile(new Blob([historyCsv(visible)],{type:'text/csv;charset=utf-8'}),'streamcloud-session-history.csv')
            if(result==='saved')setExportResult('saved')
        }catch{
            setExportResult('failed')
        }finally{
            setExporting(false)
        }
    }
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
                <label className="v3-history-toggle"><input className="v3-switch" type="checkbox" role="switch" checked={preferences.recordSessionHistory} onChange={event=>{
                    const recordSessionHistory=event.currentTarget.checked
                    void savePreferences(previous=>({...previous,recordSessionHistory}))
                }}/> Record session history</label>
            </div>
            {!storageAvailable&&<p role="alert">StreamCloud couldn’t save this setting.</p>}
            {records&&records.length>0&&<>
                <div className="v3-activity-controls v3-history-controls">
                    <div className="v3-setting">
                        <label htmlFor="history-period">Date range</label>
                        <select id="history-period" className="v3-field" value={period.days} onChange={event=>{
                            const days=Number(event.currentTarget.value)
                            setPeriod({days,since:days ? Date.now()-days*86400000 : 0})
                        }}>
                            <option value={0}>Any time</option><option value={1}>Last 24 hours</option>
                            <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
                        </select>
                    </div>
                    <div className="v3-setting"><label htmlFor="history-mode">Mode</label><select id="history-mode" className="v3-field" value={mode} onChange={event=>setMode(event.target.value)}><option value="all">All modes</option><option value="home">Remote Play</option><option value="cloud">Cloud Gaming</option></select></div>
                    <div className="v3-setting"><label htmlFor="history-outcome">Outcome</label><select id="history-outcome" className="v3-field" value={outcome} onChange={event=>setOutcome(event.target.value)}><option value="all">All outcomes</option>{Object.entries(outcomes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
                    <div className="v3-actions">
                        <button type="button" className={secondary} disabled={!visible.length||exporting} onClick={()=>void exportSessions()}><Download size={16} aria-hidden="true"/> Export CSV</button>
                        <button type="button" className={secondary} onClick={()=>{setClearError(false);setConfirmClear(true)}}>Clear history</button>
                    </div>
                </div>
                {exportResult==='saved'&&<p role="status">Session history saved.</p>}
                {exportResult==='failed'&&<p role="alert">StreamCloud couldn’t export session history.</p>}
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
        </section>:<section className="v3-panel v3-settings-panel v3-history-results" aria-label="Recorded sessions">
            <dl className="v3-activity-metrics">
                <div><dt>Sessions shown</dt><dd>{totals.count}</dd></div>
                <div><dt>Time connected</dt><dd>{duration(totals.durationSeconds)}</dd></div>
                <div><dt>Failed</dt><dd>{totals.failed}</dd></div>
            </dl>
            {!visible.length?<p className="v3-muted">No sessions match these filters.</p>:<>
            <div className="v3-activity-table v3-history-table" tabIndex={0} aria-label="Session results">
                <table>
                    <thead><tr>{['Started','Mode','Outcome',...historyMetrics.map(metric=>metric.label)].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
                    <tbody>{visible.map((session,index)=><tr key={session.startedAt+'-'+index}>
                        <td><time dateTime={new Date(session.startedAt).toISOString()}>{dateFormat.format(session.startedAt)}</time></td>
                        <td>{modes[session.type]}</td>
                        <td><span className="v3-history-outcome" data-outcome={session.outcome}>{outcomes[session.outcome]}</span></td>
                        {historyMetrics.map(metric=><td key={metric.label}>{metric.value(session)}</td>)}
                    </tr>)}</tbody>
                </table>
            </div>
            <ul className="v3-history-cards" role="list" aria-label="Session results">
                {visible.map((session,index)=><li className="v3-history-card" key={session.startedAt+'-'+index}>
                    <header>
                        <div>
                            <h3>{modes[session.type]}</h3>
                            <time dateTime={new Date(session.startedAt).toISOString()}>{dateFormat.format(session.startedAt)}</time>
                        </div>
                        <span className="v3-history-outcome" data-outcome={session.outcome}>{outcomes[session.outcome]}</span>
                    </header>
                    <dl>{historyMetrics.map(metric=><div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value(session)}</dd></div>)}</dl>
                </li>)}
            </ul>
            </>}
        </section>}
    </div>
}

function DiagnosticReports(){
    const [reportFile,setReportFile]=useState<DiagnosticsFile|null>(null)
    const [baselineFile,setBaselineFile]=useState<DiagnosticsFile|null>(null)
    const [attemptIndex,setAttemptIndex]=useState(0)
    const [baselineIndex,setBaselineIndex]=useState<number|null>(null)
    const [loading,setLoading]=useState<ReportSource|null>(null)
    const [loadError,setLoadError]=useState<{source:ReportSource;message:string}|null>(null)
    const [savedReports,setSavedReports]=useState<ReturnType<typeof readSavedDiagnostics>>([])
    const [savedError,setSavedError]=useState('')
    useEffect(()=>{
        try{setSavedReports(readSavedDiagnostics())}
        catch{setSavedError('Couldn’t load saved reports from this device.')}
    },[])
    const report=reportFile?.report
    const attempt=report?.attempts[attemptIndex]
    const baselineAttempts=baselineFile?.report.attempts??report?.attempts??[]
    const baseline=baselineIndex===null?undefined:baselineAttempts[baselineIndex]
    const comparison=attempt&&baseline?compareDiagnostics(baseline.samples,attempt.samples):null
    const summary=attempt?summarizeDiagnostics(attempt.samples):null
    const showReport=(loaded:DiagnosticsFile,source:ReportSource)=>{
        const last=loaded.report.attempts.length-1
        if(source==='baseline'){
            setBaselineFile(loaded)
            setBaselineIndex(last)
        }else{
            setReportFile(loaded)
            setAttemptIndex(last)
            if(!baselineFile)setBaselineIndex(null)
        }
    }
    const openReport=async(file:File,source:ReportSource)=>{
        setLoadError(null)
        if(file.size>diagnosticFileLimit){
            setLoadError({source,message:'Choose a StreamCloud diagnostics JSON file no larger than 2 MiB.'})
            return
        }
        setLoading(source)
        try{
            showReport({name:file.name,report:parseDiagnostics(await file.text())},source)
        }catch{
            setLoadError({source,message:'StreamCloud couldn’t open this report. Choose a diagnostics JSON export from StreamCloud.'})
        }finally{setLoading(null)}
    }
    const removeSaved=(id:string)=>{
        setSavedError('')
        try{
            removeSavedDiagnostic(id)
            setSavedReports(reports=>reports.filter(report=>report.id!==id))
        }catch{setSavedError('Couldn’t remove this saved report.')}
    }
    const clearBaseline=()=>{
        setBaselineFile(null)
        setBaselineIndex(null)
        setLoadError(null)
    }
    const filePicker=(source:ReportSource,label:string,loaded:DiagnosticsFile|null,clearLabel:string,clear:()=>void)=>
        <div className="v3-diagnostic-file">
            <label className="v3-setting v3-diagnostic-picker">{label}
                <input className="sr-only" aria-label={label} type="file" accept=".json,application/json" disabled={loading!==null} onChange={event=>{
                    const file=event.currentTarget.files?.[0]
                    event.currentTarget.value=''
                    if(file)void openReport(file,source)
                }}/>
                <span className={secondary} aria-hidden="true"><FolderOpen size={16}/>{loaded?'Replace file':'Choose file'}</span>
            </label>
            {loading===source&&<p role="status">Opening diagnostics report…</p>}
            {loadError?.source===source&&<p role="alert">{loadError.message}</p>}
            {loaded&&<div className="v3-diagnostic-file-details">
                <div><strong>{loaded.name}</strong>{source==='baseline'&&<p className="v3-muted">{reportDescription(loaded.report)}</p>}</div>
                <button type="button" className={secondary} disabled={loading!==null} onClick={clear}>{clearLabel}</button>
            </div>}
        </div>

    return <div className="v3-activity-stack">
        <section className="v3-panel v3-settings-panel">
            <h2><FileJson size={21} aria-hidden="true"/> Diagnostics reports</h2>
            <p className="v3-muted">Open a Classic or V3 diagnostics export to review a connection. Add a baseline report to compare two files. StreamCloud reads the files on this device.</p>
            <div className="v3-diagnostic-files">
                {filePicker('report','Diagnostics JSON',reportFile,'Close report',()=>{setReportFile(null);clearBaseline()})}
                {reportFile&&filePicker('baseline','Baseline diagnostics JSON',baselineFile,'Remove baseline',clearBaseline)}
            </div>
        </section>
        {(savedReports.length>0||savedError)&&<section className="v3-panel v3-settings-panel" aria-labelledby="saved-diagnostics-heading">
            <h2 id="saved-diagnostics-heading">Saved reports</h2>
            {savedReports.length>0&&<>
                <p className="v3-muted">Activity keeps the latest {savedDiagnosticLimit} reports you save on this device.</p>
                <ul className="v3-diagnostic-saved">
                    {savedReports.map(item=>{
                        const mode=item.report.type==='home'||item.report.type==='cloud'?modes[item.report.type]:modes.unknown
                        const date=dateFormat.format(item.savedAt)
                        const openSaved=(source:ReportSource)=>{
                            setLoadError(null)
                            showReport({name:`${mode} · ${date}`,report:item.report},source)
                        }
                        return <li key={item.id}>
                            <div><strong>{mode}</strong><p className="v3-muted"><time dateTime={new Date(item.savedAt).toISOString()}>{date}</time> · {item.report.attempts.at(-1)?.state}</p></div>
                            <div className="v3-actions">
                                <button type="button" className={secondary} disabled={loading!==null} onClick={()=>openSaved('report')}>Open report</button>
                                {reportFile&&<button type="button" className={secondary} disabled={loading!==null} onClick={()=>openSaved('baseline')}>Use as baseline</button>}
                                <button type="button" className={secondary} onClick={()=>removeSaved(item.id)}>Remove</button>
                            </div>
                        </li>
                    })}
                </ul>
            </>}
            {savedError&&<p role="alert">{savedError}</p>}
        </section>}
        {report&&attempt&&summary&&<section className="v3-panel v3-settings-panel" aria-label="Connection report">
            <div className="v3-activity-heading">
                <div><h2>Connection report</h2><p>{reportDescription(report)}</p></div>
                <div className="v3-activity-controls">
                    <div className="v3-setting"><label htmlFor="diag-attempt">Attempt</label><select id="diag-attempt" className="v3-field" value={attemptIndex} onChange={event=>{
                        const index=Number(event.target.value)
                        setAttemptIndex(index)
                        if(!baselineFile&&baselineIndex===index)setBaselineIndex(null)
                    }}>{report.attempts.map((item,index)=><option key={index} value={index}>Attempt {index+1} · {item.state}</option>)}</select></div>
                    {(baselineFile||report.attempts.length>1)&&<div className="v3-setting"><label htmlFor="diag-baseline">{baselineFile?'Baseline attempt':'Compare with'}</label><select id="diag-baseline" className="v3-field" value={baselineIndex??''} onChange={event=>setBaselineIndex(event.target.value===''?null:Number(event.target.value))}>
                        <option value="">Select an attempt</option>{baselineAttempts.map((item,index)=>!baselineFile&&index===attemptIndex?null:<option key={index} value={index}>Attempt {index+1} · {item.state}</option>)}
                    </select></div>}
                </div>
            </div>
            {attempt.reason&&<p className="v3-muted">Failure reason <code>{attempt.reason}</code></p>}
            {attempt.timeline&&<ConnectionTimeline events={attempt.timeline}/>}
            <AndroidConnectionRequests requests={attempt.androidRequests}/>
            <dl className="v3-activity-metrics">
                <div><dt>Connection quality</dt><dd>{qualityLabel(summary.quality)}</dd></div>
                <div><dt>Valid samples</dt><dd>{summary.sampleCount} / {attempt.samples.length}</dd></div>
                <div><dt>Packets lost</dt><dd>{summary.packetsLostDuringWindow}</dd></div>
                {attempt.request&&<>
                    <div><dt>Requested video</dt><dd>{requestedVideo(attempt.request)}</dd></div>
                    <div><dt>Attempt started by</dt><dd>{triggerLabels[attempt.request.trigger]}</dd></div>
                </>}
            </dl>
            {comparison&&<div className="v3-activity-table" tabIndex={0} aria-label="Attempt comparison">
                <table>
                    <thead><tr>{['Metric','Baseline','Selected','Change'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
                    <tbody>
                    {(attempt.request||baseline?.request)&&<tr>
                        <th scope="row">Requested video</th>
                        <td>{requestedVideo(baseline?.request)}</td><td>{requestedVideo(attempt.request)}</td><td>—</td>
                    </tr>}
                    {comparison.metrics.map(metric=><tr key={metric.key}>
                        <th scope="row">{metrics[metric.key as keyof typeof metrics]}</th>
                        <td>{measurement(metric.before,metric.unit)}</td>
                        <td>{measurement(metric.after,metric.unit)}</td>
                        <td>{metric.delta!==null&&metric.delta>0?'+':''}{measurement(metric.delta,metric.unit)}</td>
                    </tr>)}</tbody>
                </table>
            </div>}
            {attempt.samples.length>0?<div className="v3-activity-graphs">
                <StreamDiagnosticGraph samples={attempt.samples} metric="rtt" label="Latency" unit="ms" seconds={300}/>
                <StreamDiagnosticGraph samples={attempt.samples} metric="jitter" label="Jitter" unit="ms" seconds={300}/>
                <StreamDiagnosticGraph samples={attempt.samples} metric="fps" label="Frame rate" unit="fps" seconds={300}/>
                <StreamDiagnosticGraph samples={attempt.samples} metric="bitrate" label="Bitrate" unit="Mbps" seconds={300}/>
            </div>:<p className="v3-muted">This attempt has no connection samples.</p>}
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
