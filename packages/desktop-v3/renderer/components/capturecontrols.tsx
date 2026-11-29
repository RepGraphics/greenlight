import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import ClipPreview from './clippreview'
import {canShareCapture,shareCapture,type ShareResult} from '../utils/webcaptureshare'
import {webCaptureMedia,downloadWebCapture,isWebCaptureClip,webRecordingDurations,webRecordingBitrates,webReplayDurations,type WebCaptureSession,type WebCaptureState} from '../utils/webcapture'
import {recordingMimeType} from '../../../desktop/renderer/lib/streamrecording'
import {CaptureLibraryFullError,storeCapture} from '../../../desktop/renderer/lib/capturelibrary'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'

type Props = {
    surface: () => HTMLElement | null
    playing: boolean
    connected: boolean
    host: HTMLElement | null
    state: WebCaptureState
    session: WebCaptureSession
}

export default function CaptureControls({surface,playing,connected,host,state,session}:Props){
    const {preferences}=useStreamPreferences()
    const [panelRoot]=useState(()=>typeof document==='undefined'?null:document.createElement('div'))
    const [supported,setSupported]=useState(false)
    const [error,setError]=useState(false)
    const [seconds,setSeconds]=useState<number>(preferences.clipSeconds)
    const [bitrate,setBitrate]=useState<number>(preferences.clipBitrate)
    const [replaySeconds,setReplaySeconds]=useState<number>(preferences.replaySeconds)
    const [sharing,setSharing]=useState(false)
    const [storing,setStoring]=useState(false)
    const [libraryError,setLibraryError]=useState('')
    const [shareResult,setShareResult]=useState<ShareResult|null>(null)
    const [shareOptions,setShareOptions]=useState({original:false,trimmed:false})
    const shareLock=useRef(false)
    const storeLock=useRef(false)
    const mounted=useRef(false)
    const [preview,setPreview]=useState(false)
    const [previewMedia,setPreviewMedia]=useState<{blob:Blob;url:string}|null>(null)
    const {blob,filename,trim}=state
    const trimmedCopy=trim?.phase==='ready'?trim:null
    const visible=playing||state.phase!=='idle'||error
    useLayoutEffect(()=>{
        if(!visible||!host||!panelRoot)return
        // Move the panel without replacing the video element used by a running trim.
        host.appendChild(panelRoot)
        return()=>panelRoot.remove()
    },[visible,host,panelRoot])
    useEffect(()=>{
        mounted.current=true
        try{setSupported(Boolean(recordingMimeType()))}catch{setSupported(false)}
        return()=>{mounted.current=false}
    },[])
    useEffect(()=>{
        setPreview(false)
        setLibraryError('')
    },[blob])
    useEffect(()=>{
        setShareResult(null)
        setShareOptions({original:Boolean(blob&&filename&&canShareCapture(navigator,blob,filename)),trimmed:Boolean(trimmedCopy&&canShareCapture(navigator,trimmedCopy.blob,trimmedCopy.filename))})
    },[blob,filename,trimmedCopy])
    useEffect(()=>{
        if(!preview||!blob){setPreviewMedia(null);return}
        const url=URL.createObjectURL(blob)
        setPreviewMedia({blob,url})
        return()=>URL.revokeObjectURL(url)
    },[preview,blob])
    const previewUrl=previewMedia?.blob===blob?previewMedia?.url:undefined
    const replayActive=state.phase==='replay'||state.phase==='savingReplay'
    const captureActive=['capturing','recording','stopping'].includes(state.phase)
    const busy=captureActive||replayActive||trim?.phase==='running'||sharing||storing
    const canCapture=connected&&!busy&&state.phase!=='ready'
    const stored=Boolean(blob&&session.isStored(blob))
    const trimmedStored=Boolean(trimmedCopy&&session.isStored(trimmedCopy.blob))
    const safeToClear=state.phase==='ready'&&!session.hasUnsavedCapture()
    const button='rounded border border-white/20 px-4 py-2 disabled:opacity-50'
    const screenshot=()=>{
        setError(false)
        const {video}=webCaptureMedia(surface())
        if(!video){setError(true);return}
        void session.takeScreenshot(video)
    }
    const record=()=>{
        setError(false)
        const {video,audio}=webCaptureMedia(surface())
        if(!video){setError(true);return}
        session.startRecording(video,audio,{seconds,videoBitsPerSecond:bitrate,includeAudio:preferences.captureAudio})
    }
    const startReplay=()=>{
        setError(false)
        const {video,audio}=webCaptureMedia(surface())
        if(!video){setError(true);return}
        session.startReplay(video,audio,replaySeconds,preferences.captureAudio)
    }
    const download=(blob:Blob,filename:string)=>{
        setError(false)
        try{downloadWebCapture(blob,filename)}catch{setError(true)}
    }
    const saveToLibrary=async(media:Blob,name:string)=>{
        if(storeLock.current||session.isStored(media))return
        storeLock.current=true
        setStoring(true)
        setLibraryError('')
        try{
            await storeCapture(media.type==='image/png'?'screenshot':'clip',media,name)
            if(mounted.current)session.markStored(media)
        }catch(error){
            if(mounted.current)setLibraryError(error instanceof CaptureLibraryFullError
                ?'The capture library is full. Download this capture or remove an entry from the library.'
                :'StreamCloud couldn’t save this capture to the library. You can still download it.')
        }finally{
            storeLock.current=false
            if(mounted.current)setStoring(false)
        }
    }
    const share=async(media:Blob,name:string)=>{
        if(shareLock.current)return
        shareLock.current=true;setSharing(true);setShareResult(null)
        try{const result=await shareCapture(navigator,media,name);if(mounted.current)setShareResult(result)}
        finally{shareLock.current=false;if(mounted.current)setSharing(false)}
    }
    const togglePreview=()=>{
        if(preview)session.cancelTrim()
        setPreview(value=>!value)
    }
    if(!visible||!panelRoot)return null
    return createPortal(<section aria-label="Local game captures" className="v3-capture-panel rounded border border-white/10 p-3">
        <h2 className="font-semibold">{playing?'Game captures (experimental)':'Game capture'}</h2>
        {playing&&!connected&&state.phase==='idle'&&!error&&<p className="text-sm text-white/60 my-2">Capture controls will be available when the stream connects.</p>}
        {connected&&<p className="text-sm text-white/60 my-2">{preferences.captureAudio?'Captures include game audio when available.':'Captures use video only.'} Manual clips stop at the selected duration or the 128 MiB limit.</p>}
        {!connected&&state.phase==='ready'&&<p className="text-sm text-white/60 my-2">{safeToClear?'This capture is available from Captures in the sidebar.':'Your capture is still available. Save a copy before leaving this page.'}</p>}
        {connected&&supported&&<div className="flex flex-wrap gap-3 my-3">
            <label>Maximum clip duration <select className="bg-[#202020] rounded p-2" disabled={busy} value={seconds} onChange={event=>setSeconds(Number(event.target.value))}>{webRecordingDurations.map(value=><option key={value} value={value}>{value/60} min</option>)}</select></label>
            <label>Recording video bitrate <select className="bg-[#202020] rounded p-2" disabled={busy} value={bitrate} onChange={event=>setBitrate(Number(event.target.value))}>{webRecordingBitrates.map(value=><option key={value} value={value}>{value/1000000} Mbps</option>)}</select></label>
        </div>}
        {(connected||replayActive)&&supported&&<div className="my-3 rounded border border-white/10 p-3">
            <h3 className="font-semibold">Instant replay (experimental)</h3>
            <p className="text-sm text-white/60 my-2">Opt in to recording short rolling game-video segments in memory. Replay saves the current or most recent completed segment, not an exact continuous history. Saving stops the buffer. No microphone capture or uploads.</p>
            <div className="flex flex-wrap gap-2 items-center">
                <label>Replay segment <select className="bg-[#202020] rounded p-2" disabled={busy} value={replaySeconds} onChange={event=>setReplaySeconds(Number(event.target.value))}>{webReplayDurations.map(value=><option key={value} value={value}>{value} seconds</option>)}</select></label>
                {!replayActive&&<button type="button" className={button} disabled={!canCapture} onClick={startReplay}>Enable replay buffer</button>}
                {state.phase==='replay'&&<button type="button" className={button} onClick={()=>void session.saveReplay()}>Save replay and stop</button>}
                {replayActive&&<button type="button" className={button} onClick={()=>session.cancelReplay()}>Disable and discard replay</button>}
            </div>
            {state.phase==='replay'&&<p role="status">{state.replayReady?'Replay buffer ready — recording continues.':'Replay buffer enabled — recording first segment.'}</p>}
            {state.phase==='savingReplay'&&<p role="status">Finishing replay…</p>}
        </div>}
        {state.phase==='ready'&&blob&&<p role="status" className="my-2 text-sm break-words text-white/75">{filename} · {(blob.size/1048576).toFixed(2)} MiB</p>}
        <div className="flex flex-wrap gap-2">
            {connected&&<button type="button" className={button} disabled={!canCapture} onClick={screenshot}>Take screenshot</button>}
            {connected&&supported&&<button type="button" className={button} disabled={!canCapture} onClick={record}>Record clip</button>}
            {state.phase==='recording'&&<button type="button" className={button} onClick={()=>session.stop()}>Stop recording</button>}
            {state.phase==='ready'&&blob&&filename&&<>
                <button type="button" className="v3-button v3-button-primary" disabled={busy||stored} onClick={()=>void saveToLibrary(blob,filename)}>{stored?'Saved to library':'Save to library'}</button>
                <button type="button" className={button} onClick={()=>download(blob,filename)}>Download capture</button>
            </>}
            {trimmedCopy&&<>
                <button type="button" className={button} disabled={busy||trimmedStored} onClick={()=>void saveToLibrary(trimmedCopy.blob,trimmedCopy.filename)}>{trimmedStored?'Trim saved to library':'Save trim to library'}</button>
                <button type="button" className={button} onClick={()=>download(trimmedCopy.blob,trimmedCopy.filename)}>Download trimmed copy</button>
            </>}
            {blob&&filename&&shareOptions.original&&<button type="button" className={button} disabled={busy} onClick={()=>void share(blob,filename)}>Share capture</button>}
            {trimmedCopy&&shareOptions.trimmed&&<button type="button" className={button} disabled={busy} onClick={()=>void share(trimmedCopy.blob,trimmedCopy.filename)}>Share trimmed copy</button>}
        </div>
        {storing&&<p role="status">Saving capture to the library…</p>}
        {libraryError&&<p role="alert">{libraryError}</p>}
        {shareResult&&<p role="status">{shareResult==='shared'?'Capture handed to the system share chooser.':shareResult==='cancelled'?'Sharing cancelled.':shareResult==='unavailable'?'File sharing unavailable in this browser.':'Unable to share capture.'}</p>}
        {captureActive&&<p role="status">{state.phase==='recording'?'Recording…':state.phase==='stopping'?'Finishing clip…':'Capturing frame…'}</p>}
        {state.phase==='ready'&&blob&&<>
            {connected&&!safeToClear&&<p className="text-sm text-white/60">Save or discard this capture before making another.</p>}
            {trimmedCopy&&<p role="status">Trimmed copy ready to save.</p>}
            <div className="flex flex-wrap gap-2 my-2">
                <button type="button" className={button} aria-pressed={preview} onClick={togglePreview}>{preview?'Hide preview':'Preview capture'}</button>
                <button type="button" className={button} disabled={sharing||storing} onClick={()=>{session.discard();setError(false)}}>{safeToClear?'Clear from player':'Discard capture'}</button>
            </div>
            {preview&&previewUrl&&(blob.type==='image/png'
                ?<img src={previewUrl} alt="Captured game frame" className="max-w-full max-h-80"/>
                :isWebCaptureClip(blob)
                    ?<ClipPreview key={previewUrl} url={previewUrl} trim={trim} onTrim={(video,range)=>{if(!shareLock.current&&!storeLock.current)void session.trim(blob,video,range)}} onCancel={()=>session.cancelTrim()}/>
                    :<video src={previewUrl} controls preload="metadata" playsInline className="max-w-full max-h-80"/>)}
        </>}
        {(state.phase==='failed'||error)&&<div role="alert">
            <p>Couldn’t complete the capture operation.</p>
            <button type="button" className={button} onClick={()=>{if(state.phase==='failed')session.discard();setError(false)}}>Dismiss capture error</button>
        </div>}
    </section>,panelRoot)
}
