import {useCallback,useEffect,useEffectEvent,useRef,useState,type CSSProperties,type ReactNode} from 'react'
import dynamic from 'next/dynamic'
import Head from 'next/head'
import {ArrowLeft, LoaderCircle, Play, RotateCcw, Stethoscope} from 'lucide-react'
import DashboardInput from '../../../desktop/renderer/components/ui/dashboardinput'
import CaptureControls from './capturecontrols'
import {WebCaptureSession,webCaptureMedia,type WebCaptureState} from '../utils/webcapture'
import StreamWorkspace from './streamworkspace'
import ConnectionElapsed from './connectionelapsed'
import useOnline from '../hooks/useonline'
import useAndroidBack from '../hooks/useandroidback'
import ScreenWakeControl from './screenwakecontrol'
import StreamDiagnostics from './streamdiagnostics'
import {webQualityAdvice,webRecoveryBitrate} from '../utils/webqualityadvice'
import {appendWebDiagnostic,type WebDiagnosticAttempt} from '../utils/webdiagnostics'
import {beginAndroidConnectionTrace} from '../utils/androidconnectiontrace'
import type {DiagnosticRequest,DiagnosticSample} from '../../../desktop/renderer/lib/streamdiagnostics'
import {appendConnectionEvent,connectionStageLabels,type ConnectionEvent,type ConnectionStage} from '../../../desktop/renderer/lib/connectiontimeline'
import {addSession,makeSessionRecord,type SessionRecord} from '../../../desktop/renderer/lib/sessionhistory'
import ControllerCalibration from './controllercalibration'
import PictureInPictureControl from './pictureinpicturecontrol'
import VideoAppearance from './videoappearance'
import {webVideoPresentation} from '../utils/videoappearance'
import {useStreamUpscaling} from '../utils/streamupscaling'
import {normalizeVideoUpscale,videoUpscaleLabels,videoUpscaleModes} from '../../shared/upscaling'
import {useAuth} from '../contexts/AuthContext'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import {deviceWebSetup,resolveWebSetup} from '../utils/websetuppresets'
import {findTargetSetup,updateTargetSetup,type WebSetupPreferences} from '../../shared/websetup'
import {useTRPCClient} from '../utils/trpc'
import {createRemoteSession,selectStreamCredentials,type WebStreamTarget} from '../utils/remotesession'
import {startFailureDetails,startFailureReason,type StartFailureReason} from '../utils/startfailure'
import {SessionLifecycle} from '../../../desktop/renderer/lib/sessionlifecycle'
import {playbackRecoveryDelay} from '../../../desktop/renderer/lib/sessionrecovery'
import {parseSessionBitrate,sessionBitrates,sessionBitrateLabel} from '../../../desktop/renderer/lib/sessionquality'
import {webSessionInputOptions,type WebTouchMode} from '../utils/sessionoptions'
import ControllerBindings from './controllerbindings'
import KeyboardBindings from './keyboardbindings'
import {webControllerPresets,selectWebControllerPreset,parseWebDeadzone,webControllerOptions} from '../utils/controlleroptions'
import {webMicrophoneSupported,microphoneRequested,toggleWebMicrophone,webMicrophoneResult,type WebMicrophoneState} from '../utils/microphoneoptions'
import type {communicationHandler} from '@greenlight/player/client'

const SharedPlayer=dynamic(()=>import('@greenlight/player/client').then(module=>module.StreamPlayer),{ssr:false})
type Phase='idle'|'starting'|'playing'|'startFailed'|'stopping'|'stopFailed'
type StreamQuality=Pick<DiagnosticRequest,'resolution'|'bitrate'>
type ReconnectAction={destination:'reconnect';quality?:StreamQuality;trigger:Exclude<DiagnosticRequest['trigger'],'start'>}
type EndAction={destination:'browse'|'setup';quality?:StreamQuality}|ReconnectAction
const connectionFailureMessage: Record<string,string> = {
    'sdp-offer': 'StreamCloud couldn’t prepare the WebRTC offer.',
    'sdp-exchange': 'Xbox didn’t complete the WebRTC offer exchange.',
    'sdp-answer': 'StreamCloud couldn’t apply the WebRTC answer from Xbox.',
    'ice-exchange': 'Xbox didn’t complete the network route exchange.',
    'ice-connect': 'StreamCloud and Xbox couldn’t establish a working network route.',
    'transport': 'The connection to Xbox was interrupted.',
    'media': 'The stream isn’t delivering new video frames.',
    'stats': 'StreamCloud stopped receiving stream statistics.',
    'heartbeat': 'Xbox stopped responding to the session keepalive.',
    'server': 'Xbox reported a streaming session error.',
    'xbox-no-client-connection': 'Xbox ended the session because it no longer detected this device.',
    'console-timeout': 'The Xbox session didn’t become ready. Check console power and Remote Play before reconnecting.',
    'console-streaming-disabled': 'Xbox reports that Remote Play is disabled on this console.',
    'console-authorization': 'The Xbox session couldn’t finish authorization. Reopen your Xbox account if reconnecting fails.',
    'session-status': 'StreamCloud couldn’t check the Xbox streaming session.',
}
type RemotePlayProps={target:WebStreamTarget;onExit:()=>void;onPlaybackReady?:()=>void;onCheckConsole?:()=>void;consoleCheck?:ReactNode;prepareConsole?:(signal:AbortSignal,onWake:()=>void)=>Promise<void>}

export default function RemotePlay(props:RemotePlayProps){
    const {ready}=useStreamPreferences()
    if(!ready)return <main className="v3-session"><p role="status">Loading stream setup…</p></main>
    return <RemotePlaySession key={props.target.type+':'+props.target.id} {...props}/>
}

function RemotePlaySession({target,onExit,onPlaybackReady,onCheckConsole,consoleCheck,prepareConsole}:RemotePlayProps){
    const {getxHomeToken,getxCloudToken,getUserRefreshToken,authState,desktop,setupPresets,rememberSetup,forgetSetup}=useAuth()
    const {preferences,savePreferences,storageAvailable}=useStreamPreferences()
    const cloud=target.type==='cloud'
    const savedTarget=findTargetSetup(preferences.targetSetups,target.type,target.id)
    const targetLabel=cloud?'this game':'this Xbox'
    const [initial]=useState(()=>resolveWebSetup(target.type,preferences,setupPresets,target.id))
    const mode=cloud?'Cloud Gaming':'Remote Play'
    const client=useTRPCClient()
    const lifecycle=useRef(new SessionLifecycle())
    const preparation=useRef<AbortController|null>(null)
    const setupScope=useRef<HTMLElement>(null)
    const playerSurface=useRef<HTMLDivElement|null>(null)
    const mounted=useRef(false)
    const phaseRef=useRef<Phase>('idle')
    const [phase,setPhase]=useState<Phase>('idle')
    const [status,setStatus]=useState('Initializing')
    const [videoReady,setVideoReady]=useState(false)
    const [playedVideo,setPlayedVideo]=useState(false)
    const [automaticRetryAvailable,setAutomaticRetryAvailable]=useState(true)
    const automaticRetryTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
    const [samples,setSamples]=useState<DiagnosticSample[]>([])
    const latestSamples=useRef<DiagnosticSample[]>([])
    const [timeline,setTimeline]=useState<ConnectionEvent[]>([])
    const latestTimeline=useRef<ConnectionEvent[]>([])
    const historyAttempt=useRef<{startedAt:number;connectedAt:number;stoppedAt?:number}|null>(null)
    const [attemptRequest,setAttemptRequest]=useState<DiagnosticRequest>()
    const [previousAttempts,setPreviousAttempts]=useState<WebDiagnosticAttempt[]>([])
    const [failureReason,setFailureReason]=useState('')
    const [startupFailure,setStartupFailure]=useState<StartFailureReason>('start-unconfirmed')
    const [defaultsUpdated,setDefaultsUpdated]=useState(false)
    const [setupMessage,setSetupMessage]=useState('')
    const savingTarget=useRef(false)
    const [targetPending,setTargetPending]=useState(false)
    const endAction=useRef<EndAction>({destination:'browse'})
    const [pendingReconnect,setPendingReconnect]=useState<ReconnectAction|null>(null)
    const diagnosticStart=useRef(0)
    const androidTrace=useRef<ReturnType<typeof beginAndroidConnectionTrace>|null>(null)
    const [adapter,setAdapter]=useState<communicationHandler|null>(null)
    const [resolution,setResolution]=useState(initial.resolution)
    const [bitrate,setBitrate]=useState(initial.bitrate)
    const [qualityDraft,setQualityDraft]=useState<StreamQuality|null>(null)
    const [consolePaired,setConsolePaired]=useState(initial.consolePaired)
    const [multipleControllers,setMultipleControllers]=useState(initial.multipleControllers)
    const [keyframe,setKeyframe]=useState(0)
    const [muted,setMuted]=useState(preferences.muted)
    const [capture,setCapture]=useState<WebCaptureState>({phase:'idle'})
    const [captureSession]=useState(()=>new WebCaptureSession(setCapture))
    const [captureHost,setCaptureHost]=useState<HTMLDivElement|null>(null)
    const [leaveRequested,setLeaveRequested]=useState(false)
    const [micAvailable,setMicAvailable]=useState(false)
    const [mic,setMic]=useState<WebMicrophoneState>('off')
    const [volume,setVolume]=useState(initial.volume)
    const [showStats,setShowStats]=useState(initial.showStats)
    const [filters,setFilters]=useState(initial.filters)
    const [videoUpscale,setVideoUpscale]=useState(initial.videoUpscale??preferences.videoUpscale)
    const upscaleStatus=useStreamUpscaling(playerSurface,videoUpscale,phase==='playing'&&status==='Connected'&&videoReady)
    const presentation=webVideoPresentation(filters)
    const [profile,setProfile]=useState(initial.profile)
    const customControllerDefaults=preferences.deadzone!==null||preferences.invertY!==null||preferences.swapSticks!==null||preferences.buttonMapping!==null
    const [preset,setPreset]=useState<string>(
        savedTarget||setupPresets[target.type]||customControllerDefaults?'custom':preferences.preset
    )
    const [advancedOpen,setAdvancedOpen]=useState(false)
    const [vibration,setVibration]=useState(initial.vibration)
    const [touch,setTouch]=useState<WebTouchMode>(initial.touch)
    const [keyboard,setKeyboard]=useState(initial.keyboard)
    const [keyboardControls,setKeyboardControls]=useState(initial.keyboardControls??preferences.keyboardControls)
    const inputOptions=webSessionInputOptions(target.type,consolePaired,multipleControllers,touch,keyboard,keyboardControls)
    const controllerOptions=webControllerOptions(profile,vibration,inputOptions.consoleController)
    const [guide,setGuide]=useState(0)
    const [guideMissing,setGuideMissing]=useState(false)
    const transition=(value:Phase)=>{phaseRef.current=value;if(mounted.current)setPhase(value)}
    const setEndAction=(action:EndAction)=>{
        endAction.current=action
        setPendingReconnect(action.destination==='reconnect'?action:null)
    }
    const markConnectionStage=(stage:ConnectionStage)=>{
        const elapsed=(performance.now()-diagnosticStart.current)/1000
        const next=appendConnectionEvent(latestTimeline.current,stage,elapsed)
        if(next===latestTimeline.current)return
        latestTimeline.current=next
        setTimeline(next)
    }
    const recordHistory=useCallback((outcome:SessionRecord['outcome'])=>{
        const attempt=historyAttempt.current
        historyAttempt.current=null
        if(!attempt||(!attempt.connectedAt&&outcome!=='failed'))return
        addSession(makeSessionRecord(attempt.startedAt,attempt.connectedAt,attempt.stoppedAt??Date.now(),target.type,outcome,latestSamples.current))
    },[target.type])
    const failStart=(cause:unknown)=>{
        preparation.current?.abort()
        const reason=startFailureReason(cause)
        markConnectionStage('failed')
        setStartupFailure(reason)
        setFailureReason(reason)
        setStatus('Failed')
        recordHistory('failed')
        transition('startFailed')
    }
    useEffect(()=>{
        mounted.current=true
        setMicAvailable(webMicrophoneSupported(window.isSecureContext,navigator.mediaDevices))
        const warn=(event:BeforeUnloadEvent)=>{
            if(phaseRef.current==='idle'&&!captureSession.hasUnsavedCapture())return
            event.preventDefault();event.returnValue=''
        }
        const hide=()=>{if(document.hidden)setMic('off')}
        const pageHide=()=>recordHistory('interrupted')
        window.addEventListener('beforeunload',warn)
        window.addEventListener('pagehide',pageHide)
        document.addEventListener('visibilitychange',hide)
        return()=>{
            mounted.current=false
            preparation.current?.abort()
            androidTrace.current?.close()
            window.removeEventListener('beforeunload',warn)
            window.removeEventListener('pagehide',pageHide)
            document.removeEventListener('visibilitychange',hide)
            captureSession.reset()
            pageHide()
            if(phaseRef.current!=='idle')void lifecycle.current.end()
        }
    },[captureSession,recordHistory])
    const start=(request:DiagnosticRequest={resolution,bitrate,trigger:'start'})=>{
        if(phaseRef.current!=='idle')return
        if(request.trigger==='start'||request.trigger==='quality-restart')setAutomaticRetryAvailable(true)
        setAttemptRequest(request)
        setLeaveRequested(false)
        setVideoReady(false)
        setPlayedVideo(false)
        setQualityDraft(null)
        historyAttempt.current=preferences.recordSessionHistory?{startedAt:Date.now(),connectedAt:0}:null
        latestSamples.current=[]
        latestTimeline.current=[]
        diagnosticStart.current=performance.now();setSamples([]);setFailureReason('')
        androidTrace.current?.close()
        if(process.env.NEXT_PUBLIC_BUILD_TARGET==='android')androidTrace.current=beginAndroidConnectionTrace(diagnosticStart.current)
        markConnectionStage('starting')
        try{
            const {token,host}=selectStreamCredentials(target,getxHomeToken(),getxCloudToken(),{
                home:authState?.streamingTokens?.xHomeToken?.data.offeringSettings?.regions,
                cloud:authState?.streamingTokens?.xCloudToken?.data.offeringSettings?.regions,
            })
            const authorization=desktop?{kind:'desktop' as const}:{kind:'web' as const,refreshToken:getUserRefreshToken()||''}
            const remote=createRemoteSession({
                start:input=>client.streaming_start_stream.mutate(input),
                stop:input=>client.streaming_stop_stream.mutate(input),
                status:input=>client.streaming_get_status.mutate(input),
                sdp:input=>client.streaming_send_sdp_offer.mutate(input),
                chat:input=>client.streaming_send_chat_sdp.mutate({...input,offer:{type:'offer',sdp:input.offer.sdp??''}}),
                ice:input=>client.streaming_send_ice_candidates.mutate(input),
                connect:input=>client.streaming_send_msal_token.mutate(input),
                keepalive:input=>client.streaming_send_keepalive.mutate(input),
            },{id:target.id,type:target.type,host,language:preferences.gameLanguage||token.language,resolution:request.resolution},token,authorization,stage=>{
                if(!mounted.current||phaseRef.current!=='playing')return
                markConnectionStage(stage)
                if(stage==='queued')setStatus('Queued')
                if(stage==='authorizing'||stage==='provisioning')setStatus('Provisioning')
            })
            transition('starting');setStatus('Provisioning')
            const controller=new AbortController()
            preparation.current=controller
            lifecycle.current.begin({
                start:async()=>{
                    try{
                        await prepareConsole?.(controller.signal,()=>{
                            setStatus('Waking Xbox')
                            markConnectionStage('waking')
                        })
                        controller.signal.throwIfAborted()
                        setStatus('Provisioning')
                        markConnectionStage('provisioning')
                        return await remote.start()
                    }finally{
                        if(preparation.current===controller)preparation.current=null
                    }
                },
                stop:remote.stop,
                onSession:path=>{
                    if(!mounted.current||phaseRef.current!=='starting')return
                    markConnectionStage('assigned')
                    setAdapter(remote.player(path));transition('playing')
                },
                onError:(reason,cause)=>{
                    if(!mounted.current||phaseRef.current!=='starting')return
                    if(reason==='stop'){
                        recordHistory('failed')
                        setEndAction({destination:'setup'})
                        transition('stopFailed')
                    }
                    else failStart(cause)
                },
            })
        }catch(cause){failStart(cause)}
    }
    const leaveSetup=useCallback(()=>{
        if(captureSession.hasUnsavedCapture())setLeaveRequested(true)
        else onExit()
    },[captureSession,onExit])
    useAndroidBack(()=>{
        if(phaseRef.current!=='idle')return false
        if(leaveRequested)setLeaveRequested(false)
        else leaveSetup()
        return true
    })
    const end=async(action:EndAction={destination:'browse'})=>{
        if(phaseRef.current==='stopping')return
        if(phaseRef.current==='idle'){leaveSetup();return}
        preparation.current?.abort()
        setEndAction(action.destination==='browse'&&captureSession.hasUnsavedCapture()?{destination:'setup'}:action)
        if(historyAttempt.current)historyAttempt.current.stoppedAt??=Date.now()
        captureSession.suspendLiveCapture()
        transition('stopping');setMic('off');setAdapter(null)
        const stopped=await lifecycle.current.end()
        if(!mounted.current)return
        if(!stopped){transition('stopFailed');return}

        recordHistory('ended')
        androidTrace.current?.close()
        const next=endAction.current
        const {destination,quality}=next
        setEndAction({destination:'browse'})
        transition('idle');setStatus('Initializing');setGuideMissing(false)
        if(destination==='browse'){onExit();return}
        if(attemptRequest){
            const ended={state:status,reason:failureReason,samples:latestSamples.current,timeline:latestTimeline.current,request:attemptRequest,
                androidRequests:androidTrace.current?.read()}
            setPreviousAttempts(attempts=>[...attempts.slice(-2),ended])
        }
        if(quality){setResolution(quality.resolution);setBitrate(quality.bitrate)}
        if(next.destination==='reconnect'){start({...(quality??{resolution,bitrate}),trigger:next.trigger});return}
        setAttemptRequest(undefined)
        latestTimeline.current=[];setTimeline([]);setSamples([]);setFailureReason('')
    }
    const online=useOnline()
    const retryDelay=phase==='playing'&&status==='Error'&&automaticRetryAvailable
        ? playbackRecoveryDelay(preferences.remoteAutoReconnect,cloud,playedVideo,failureReason):null
    const retryAfterFailure=useEffectEvent(()=>{
        if(!mounted.current||phaseRef.current!=='playing'||retryDelay===null||!navigator.onLine)return
        setAutomaticRetryAvailable(false)
        const elapsed=(performance.now()-diagnosticStart.current)/1000
        const nextBitrate=webRecoveryBitrate(latestSamples.current,bitrate,elapsed,failureReason,preferences.remoteAdaptiveReconnect)
        const quality=nextBitrate===null?undefined:{resolution,bitrate:nextBitrate}
        void end({destination:'reconnect',quality,trigger:'automatic-reconnect'})
    })
    useEffect(()=>{
        if(retryDelay===null||!online)return
        const timer=setTimeout(()=>retryAfterFailure(),retryDelay)
        automaticRetryTimer.current=timer
        return()=>clearTimeout(timer)
    },[retryDelay,online])
    const cancelAutomaticRetry=()=>{
        clearTimeout(automaticRetryTimer.current)
        setAutomaticRetryAvailable(false)
    }
    const advice=phase==='playing'&&status==='Connected'?webQualityAdvice(samples,bitrate,Math.max(0,(typeof performance==='undefined'?0:performance.now())-diagnosticStart.current)/1000,status):null
    const applyAdvice=()=>{
        if(phaseRef.current!=='playing'||status!=='Connected')return
        const cap=webQualityAdvice(samples,bitrate,(performance.now()-diagnosticStart.current)/1000,status)
        if(cap!==null)void end({destination:'setup',quality:{resolution,bitrate:cap}})
    }
    const saveSetupDefaults=()=>{
        void savePreferences(cloud?{...preferences,resolution,bitrate}:{...preferences,remoteResolution:resolution,remoteBitrate:bitrate,consolePaired})
        setDefaultsUpdated(true)
    }
    const currentSetup=():WebSetupPreferences=>({resolution,bitrate,profile,vibration,touch,keyboard,keyboardControls,multipleControllers,consolePaired,volume,showStats,filters,videoUpscale})
    const rememberCurrentSetup=()=>{
        rememberSetup(target.type,currentSetup())
        setSetupMessage('Setup remembered for this sign-in only.')
    }
    const applySetup=(next:WebSetupPreferences,custom:boolean)=>{
        setResolution(next.resolution);setBitrate(next.bitrate);setConsolePaired(next.consolePaired);setMultipleControllers(next.multipleControllers)
        setVolume(next.volume);setShowStats(next.showStats);setFilters(next.filters);setVideoUpscale(next.videoUpscale??preferences.videoUpscale);setProfile(next.profile);setVibration(next.vibration);setTouch(next.touch);setKeyboard(next.keyboard);setKeyboardControls(next.keyboardControls??preferences.keyboardControls)
        setPreset(custom||customControllerDefaults?'custom':preferences.preset)
        setMuted(preferences.muted);setAdvancedOpen(false);setDefaultsUpdated(false)
    }
    const restoreDeviceDefaults=()=>{
        applySetup(deviceWebSetup(target.type,preferences),false)
        forgetSetup(target.type)
        setSetupMessage('Device defaults applied to this session.')
    }
    const saveTargetSetup=async(remove=false)=>{
        if(savingTarget.current)return
        savingTarget.current=true
        setTargetPending(true)
        setSetupMessage('')
        const updated={...preferences,targetSetups:updateTargetSetup(preferences.targetSetups,target.type,target.id,remove?null:currentSetup(),target.name)}
        if(remove)applySetup(resolveWebSetup(target.type,updated,setupPresets,target.id),Boolean(setupPresets[target.type]))
        const saved=await savePreferences(updated)
        savingTarget.current=false
        if(!mounted.current)return
        setTargetPending(false)
        const success=remove?'Saved setup cleared for '+targetLabel+'.':'Setup saved for '+targetLabel+'.'
        setSetupMessage(saved?success:'This change applies until the window closes. Local storage is unavailable.')
    }
    const button='v3-button v3-button-secondary'
    const checkConsole=onCheckConsole&&<button type="button" className={button} onClick={()=>{
        if(phaseRef.current==='stopping'||phaseRef.current==='starting')return
        if(phaseRef.current==='playing')cancelAutomaticRetry()
        onCheckConsole()
    }}><Stethoscope size={16} aria-hidden="true"/> Check this Xbox</button>
    const completedAttempt=phase==='idle'?previousAttempts.at(-1):undefined
    const diagnosticAttempt=completedAttempt??{samples,timeline,state:status,reason:failureReason,request:attemptRequest}
    const diagnostics={
        ...diagnosticAttempt,timeline:diagnosticAttempt.timeline??[],type:target.type,status:diagnosticAttempt.state,
        readAndroidRequests:()=>completedAttempt ? completedAttempt.androidRequests : androidTrace.current?.read(),
        previousAttempts:completedAttempt?previousAttempts.slice(0,-1):previousAttempts,recommendedCap:advice,onApplyRecommendation:applyAdvice,
    }
    const playing=phase==='playing'&&adapter!==null&&status!=='Error'
    const connected=playing&&status==='Connected'
    const requestedQuality=qualityDraft??{resolution,bitrate}
    const activeCapture=capture.phase!=='idle'&&capture.phase!=='ready'&&capture.phase!=='failed'
    const canRestartQuality=connected&&videoReady&&!activeCapture&&(requestedQuality.resolution!==resolution||requestedQuality.bitrate!==bitrate)
    useEffect(()=>{
        if(!connected||!videoReady||playedVideo||phaseRef.current!=='playing')return
        setPlayedVideo(true)
        onPlaybackReady?.()
    },[onPlaybackReady,connected,videoReady,playedVideo])
    const lastStage=timeline.at(-1)?.stage
    const displayStatus=connected?(videoReady?'Connected':'Waiting for video…')
        : lastStage&&lastStage!=='video'?connectionStageLabels[lastStage]+'…':'Connecting…'
    const captureControls=<CaptureControls playing={playing} connected={connected} host={captureHost} surface={()=>playerSurface.current} state={capture} session={captureSession}/>
    if(playing&&adapter){
        const captureStatus=capture.phase==='recording'?'Recording':capture.phase==='replay'?'Replay active':
            capture.phase==='stopping'||capture.phase==='savingReplay'?'Finishing clip':capture.phase==='ready'?'Capture ready':''
        return <>{captureControls}<main className="v3-stream-page">
            <Head><title>{target.name} · StreamCloud V3</title></Head>
            <StreamWorkspace name={target.name} mode={mode} status={displayStatus} muted={muted} volume={volume} microphoneActive={mic==='active'} captureStatus={captureStatus}
                connectingSince={playedVideo?undefined:diagnosticStart.current}
                onMute={()=>setMuted(value=>!value)} onVolume={setVolume} onEnd={()=>void end()}
                shortcuts={preferences.playbackShortcuts}
                screenshotReady={capture.phase==='idle'||capture.phase==='failed'}
                onScreenshot={()=>void captureSession.takeScreenshot(webCaptureMedia(playerSurface.current).video)}
                guideUnavailable={connected&&guideMissing} onGuide={inputOptions.consoleController?undefined:()=>{
                    setGuideMissing(false)
                    const video=keyboard?playerSurface.current?.querySelector('video'):null
                    if(video){
                        video.tabIndex=0
                        video.focus({preventScroll:true})
                    }
                    setGuide(value=>value+1)
                }} tools={{
                    Playback:<>
                        <VideoAppearance value={filters} onChange={setFilters}/>
                        <label className="v3-setting">GPU upscaling <select className="v3-field" value={videoUpscale} onChange={event=>setVideoUpscale(normalizeVideoUpscale(event.target.value))}>
                            {videoUpscaleModes.map(mode=><option key={mode} value={mode}>{videoUpscaleLabels[mode]}</option>)}
                        </select></label>
                        {upscaleStatus&&<p role="status" className="v3-muted">{upscaleStatus}</p>}
                        <PictureInPictureControl surface={()=>playerSurface.current}/>
                        <ScreenWakeControl playing={connected&&videoReady}/>
                        <button type="button" className={button} disabled={targetPending} onClick={()=>void saveTargetSetup()}>Save setup for {targetLabel}</button>
                        <button type="button" className={button} onClick={rememberCurrentSetup}>Remember current setup for this sign-in</button>
                        {setupMessage&&<p role="status">{setupMessage}</p>}
                    </>,
                    Input:<>
                        {inputOptions.consoleController?<p>Use the controller connected to your Xbox.</p>:<>
                            <label className="v3-setting">Touch input <select className="v3-field" value={touch} onChange={event=>{const value=event.target.value;setTouch(value==='direct'||value==='controller'?value:'off');setGuideMissing(false)}}><option value="off">Off</option><option value="controller">On-screen controller</option><option value="direct">Direct touch (experimental)</option></select></label>
                            <button type="button" className={button} aria-pressed={keyboard} onClick={()=>{setKeyboard(value=>!value);setGuideMissing(false)}}>Keyboard &amp; mouse controller</button>
                            {inputOptions.directTouch&&<p className="v3-muted">Direct touch requires a compatible Xbox title.</p>}
                            {keyboard&&<>
                                <p className="v3-muted">Click the video to play. When mouse capture is active, press Escape to release the pointer.</p>
                                <KeyboardBindings value={keyboardControls} onChange={setKeyboardControls}/>
                            </>}
                        </>}
                        {micAvailable&&adapter.sendChatSDP?<>
                            <button type="button" className={button} disabled={!connected} aria-pressed={microphoneRequested(mic)} onClick={()=>setMic(previous=>toggleWebMicrophone(previous,micAvailable,phaseRef.current==='playing'&&connected))}>{mic==='requesting'?'Cancel microphone request':mic==='active'?'Disable microphone':'Enable microphone (experimental)'}</button>
                            <p className="v3-muted">Voice chat requires permission and Xbox support. Playback mute leaves the microphone on. Hiding the page turns voice chat off.</p>
                            {mic==='requesting'&&<p role="status">Requesting microphone permission and negotiating voice chat…</p>}
                            {mic==='active'&&<p role="status">Your voice may be transmitted to Xbox.</p>}
                            {mic==='failed'&&<p role="alert">Microphone unavailable or disconnected. Check permissions and Xbox chat support before retrying.</p>}
                        </>:<p className="v3-muted">Voice chat is unavailable in this session.</p>}
                    </>,
                    Captures:<div className="v3-capture-host" ref={setCaptureHost}/>,
                    Connection:<>
                        <div className="v3-actions">
                            <button type="button" className={button} aria-pressed={showStats} onClick={()=>setShowStats(value=>!value)}>Streaming statistics</button>
                            <button type="button" className={button} disabled={!connected} onClick={()=>setKeyframe(value=>value+1)}>Request video refresh</button>
                        </div>
                        <section className="v3-stream-quality" aria-labelledby="v3-stream-quality-title">
                            <h3 id="v3-stream-quality-title">Requested stream quality</h3>
                            <div className="v3-stream-quality-options">
                                <label className="v3-setting">Resolution <select className="v3-field" value={requestedQuality.resolution} onChange={event=>{
                                    setQualityDraft({...requestedQuality,resolution:event.target.value==='720'?720:1080})
                                }}><option value="720">720p</option><option value="1080">1080p</option></select></label>
                                <label className="v3-setting">Requested bitrate <select className="v3-field" value={requestedQuality.bitrate} onChange={event=>{
                                    const cap=parseSessionBitrate(event.target.value)
                                    if(cap!==null)setQualityDraft({...requestedQuality,bitrate:cap})
                                }}>{sessionBitrates.map(cap=><option key={cap} value={cap}>{sessionBitrateLabel(cap,'Automatic')}</option>)}</select></label>
                            </div>
                            <p className="v3-muted">Restarting closes this session and requests the selected quality. {cloud&&'You may rejoin the Xbox Cloud Gaming queue.'}</p>
                            {activeCapture&&<p className="v3-muted">Finish the active capture or stop instant replay before restarting.</p>}
                            <button type="button" className={button} disabled={!canRestartQuality} onClick={()=>{
                                if(canRestartQuality&&phaseRef.current==='playing')void end({destination:'reconnect',quality:requestedQuality,trigger:'quality-restart'})
                            }}><RotateCcw size={16} aria-hidden="true"/> Restart with selected quality</button>
                        </section>
                        <StreamDiagnostics {...diagnostics} embedded/>
                        <button type="button" className={button} onClick={()=>void end({destination:'setup'})}>End stream and return to setup</button>
                    </>,
                }}>
                <div ref={playerSurface} className="web-remote-player" style={{'--gl-web-video-filter':presentation.filter} as CSSProperties} onLoadedDataCapture={event=>{
                    if(videoReady||phaseRef.current!=='playing'||!(event.target instanceof HTMLVideoElement)||event.target.videoWidth<=0)return
                    if(!latestTimeline.current.some(item=>item.stage==='video'))markConnectionStage('video')
                    setVideoReady(true)
                }}>
                    {presentation.kernel&&<svg width="0" height="0" aria-hidden="true" style={{position:'absolute',pointerEvents:'none'}}><defs><filter id="gl-stream-sharpen" colorInterpolationFilters="sRGB"><feConvolveMatrix order={3} kernelMatrix={presentation.kernel} divisor={1} edgeMode="duplicate" preserveAlpha={true}/></filter></defs></svg>}
                    <SharedPlayer
                        communicationHandler={adapter}
                        onStatusChanged={value=>{
                            if(phaseRef.current!=='playing')return
                            setStatus(value)
                            const attempt=historyAttempt.current
                            if(value==='Connected'){
                                markConnectionStage('connected')
                                if(attempt&&!attempt.connectedAt)attempt.connectedAt=Date.now()
                            }
                            if(value==='Reconnecting')markConnectionStage('reconnecting')
                            if(value==='Error'){markConnectionStage('failed');recordHistory('failed')}
                            if(value!=='Connected'){captureSession.suspendLiveCapture();setMic('off')}
                        }}
                        useWebGpu={false}
                        {...inputOptions}
                        {...controllerOptions}
                        videoBitrate={attemptRequest?.bitrate??bitrate}
                        volume={volume}
                        muted={muted}
                        microphone={micAvailable&&connected&&microphoneRequested(mic)}
                        onMicrophoneStatus={(active,error)=>{if(phaseRef.current==='playing')setMic(previous=>webMicrophoneResult(previous,active,error))}}
                        showStats={showStats}
                        onMetrics={metrics=>{
                            if(!mounted.current||phaseRef.current!=='playing')return
                            const elapsed=(performance.now()-diagnosticStart.current)/1000
                            latestSamples.current=appendWebDiagnostic(latestSamples.current,metrics,elapsed)
                            setSamples(latestSamples.current)
                        }}
                        onFailureReason={reason=>{if(mounted.current&&phaseRef.current==='playing')setFailureReason(reason)}}
                        keyframeRequest={keyframe}
                        guideRequest={guide}
                        onGuideUnavailable={()=>setGuideMissing(true)}
                    />
                </div>
            </StreamWorkspace>
        </main></>
    }
    return <>{captureControls}<main className="v3-session" ref={setupScope}>
        <Head><title>{target.name} · StreamCloud V3</title></Head>
        <DashboardInput enabled scope={setupScope} keyboardNavigation={false} onBack={phase==='idle'?leaveSetup:undefined}/>
        <header className="v3-page-header v3-session-header">
            <div><p>{mode}</p><h1>{target.name}</h1></div>
            {phase==='idle'&&<button type="button" className={button} onClick={leaveSetup}><ArrowLeft size={17} aria-hidden="true"/> Back to {cloud?'library':'consoles'}</button>}
        </header>
        {phase==='idle'&&leaveRequested&&captureSession.hasUnsavedCapture()&&<section className="v3-panel v3-start-failure">
            <p role="alert">Leaving clears the capture from this page. You can save a copy below.</p>
            <div className="v3-actions">
                <button type="button" className={button} onClick={()=>setLeaveRequested(false)}>Stay here</button>
                <button type="button" className={button} onClick={onExit}>Clear capture and leave</button>
            </div>
        </section>}
        {phase==='idle'&&<div className="v3-retained-captures" ref={setCaptureHost}/>}
        {phase==='idle'&&<div className="v3-panel v3-settings-panel v3-session-setup">
            <h2>Stream setup</h2>
            <div className="v3-settings-grid">
                <label className="v3-setting">Resolution <select className="v3-field" value={resolution} onChange={event=>setResolution(event.target.value==='720'?720:1080)}><option value="720">720p</option><option value="1080">1080p</option></select></label>
                <label className="v3-setting">Requested bitrate <select className="v3-field" value={bitrate} onChange={event=>{const value=parseSessionBitrate(event.target.value);if(value!==null)setBitrate(value)}}>{sessionBitrates.map(cap=><option key={cap} value={cap}>{sessionBitrateLabel(cap,'Automatic')}</option>)}</select></label>
                <label className="v3-setting">GPU upscaling <select className="v3-field" value={videoUpscale} onChange={event=>setVideoUpscale(normalizeVideoUpscale(event.target.value))}>
                    {videoUpscaleModes.map(mode=><option key={mode} value={mode}>{videoUpscaleLabels[mode]}</option>)}
                </select></label>
            </div>
            {!cloud&&<label className="flex items-center gap-2"><input type="checkbox" checked={consolePaired} onChange={event=>{setConsolePaired(event.target.checked);if(event.target.checked)setAdvancedOpen(false)}}/> Controller connected directly to Xbox</label>}
            {!inputOptions.consoleController&&<label className="flex items-center gap-2"><input type="checkbox" checked={multipleControllers} onChange={event=>setMultipleControllers(event.target.checked)}/> Multiple local controllers (experimental)</label>}
            {!inputOptions.consoleController&&<label className="flex items-center gap-2"><input type="checkbox" checked={keyboard} onChange={event=>setKeyboard(event.target.checked)}/> Keyboard &amp; mouse controller emulation</label>}
            {!inputOptions.consoleController&&keyboard&&<KeyboardBindings value={keyboardControls} onChange={setKeyboardControls}/>}
            {!inputOptions.consoleController&&<label className="v3-setting">Touch input <select className="v3-field" value={touch} onChange={event=>{const value=event.target.value;setTouch(value==='direct'||value==='controller'?value:'off')}}><option value="off">Off</option><option value="controller">On-screen controller</option><option value="direct">Direct touch (experimental)</option></select></label>}
            {!inputOptions.consoleController&&<details className="w-full rounded border border-white/10 p-3" onToggle={event=>{if(event.target===event.currentTarget)setAdvancedOpen(event.currentTarget.open)}}><summary className="cursor-pointer">Advanced physical controller options</summary><div className="flex flex-wrap gap-3 mt-3 items-center">
                <label>Preset <select className="bg-[#202020] rounded p-2" value={preset} onChange={event=>{if(event.target.value==='custom')return;setProfile(selectWebControllerPreset(event.target.value));setPreset(event.target.value)}}>{Object.entries(webControllerPresets).map(([id,item])=><option key={id} value={id}>{item.name}</option>)}{preset==='custom'&&<option value="custom">Custom</option>}</select></label>
                <label>Stick deadzone: {Math.round(profile.v3_deadzone*100)}% <input type="range" min="0" max="50" step="1" value={Math.round(profile.v3_deadzone*100)} onChange={event=>{const value=parseWebDeadzone(event.target.value);if(value!==null){setProfile(previous=>({...previous,v3_deadzone:value}));setPreset('custom')}}}/></label>
                <label><input type="checkbox" checked={profile.v3_invert_y} onChange={event=>{setProfile(previous=>({...previous,v3_invert_y:event.target.checked}));setPreset('custom')}}/> Invert Y axes</label>
                <label><input type="checkbox" checked={profile.v3_swap_sticks} onChange={event=>{setProfile(previous=>({...previous,v3_swap_sticks:event.target.checked}));setPreset('custom')}}/> Swap sticks</label>
                <label><input type="checkbox" checked={vibration} onChange={event=>setVibration(event.target.checked)}/> Controller vibration</label>
                <button type="button" className={button} onClick={()=>{setProfile(selectWebControllerPreset('standard'));setPreset('standard');setVibration(true)}}>Reset controller options</button>
                {advancedOpen&&<ControllerBindings mapping={profile.v3_button_mapping} onChange={mapping=>{setProfile(previous=>({...previous,v3_button_mapping:mapping}));setPreset('custom')}}/>}
                <p className="w-full text-sm text-white/60">These options apply to local physical controllers for this session. Vibration requires compatible browser and hardware support.</p>
            </div></details>}
            <p className="v3-muted">Xbox and your connection determine the incoming picture. GPU upscaling applies to playback on this screen.</p>
            {!inputOptions.consoleController&&<ControllerCalibration deadzone={profile.v3_deadzone} onApply={value=>{setProfile(previous=>({...previous,v3_deadzone:value}));setPreset('custom')}}/>}
            <div className="v3-actions">
                <button type="button" className="v3-button v3-button-primary" onClick={()=>start()}><Play size={17} aria-hidden="true"/> Start {mode}</button>
                {checkConsole}
                <button type="button" className={button} disabled={targetPending} onClick={()=>void saveTargetSetup()}>Save setup for {targetLabel}</button>
                {savedTarget&&<button type="button" className={button} disabled={targetPending} onClick={()=>void saveTargetSetup(true)}>Clear saved setup</button>}
            </div>
            <details className="v3-setup-options">
                <summary>More setup options</summary>
                <p className="v3-muted">A saved console or game setup takes priority over sign-in and device defaults. Microphone and mute follow the usual session and device settings.</p>
                <div className="v3-actions">
                    <button type="button" className={button} disabled={targetPending} onClick={saveSetupDefaults}>Save stream defaults</button>
                    <button type="button" className={button} onClick={rememberCurrentSetup}>Remember setup for this sign-in</button>
                    <button type="button" className={button} disabled={targetPending} onClick={restoreDeviceDefaults}>Restore device defaults</button>
                </div>
            </details>
            {setupMessage&&<p role="status">{setupMessage}</p>}
            {defaultsUpdated&&<p className="v3-muted" role="status">{storageAvailable?'Defaults updated for '+mode+'.':'Defaults updated for this window. Storage is unavailable.'}</p>}
        </div>}
        {phase==='starting'&&<section className="v3-panel v3-stream-progress">
            <LoaderCircle size={24} aria-hidden="true"/>
            <div><h2 role="status">{status==='Waking Xbox'?'Waking Xbox…':'Starting Xbox session…'}</h2><ConnectionElapsed startedAt={diagnosticStart.current}/>{cloud&&<p>Cloud Gaming may queue your session. Starting again after cancelling may rejoin the queue.</p>}</div>
        </section>}
        {phase==='playing'&&status==='Error'&&<section className="v3-panel v3-start-failure">
            <div role="alert"><h2>Connection failed</h2><p>{connectionFailureMessage[failureReason]??'The stream disconnected.'}</p></div>
            {cloud&&<p>Reconnecting may put you back in the Xbox Cloud Gaming queue.</p>}
            {retryDelay!==null&&<div className="v3-actions">
                <p role="status">{online?'StreamCloud will attempt an automatic reconnect shortly.':'Waiting for this device to come back online.'}</p>
                <button type="button" className={button} onClick={cancelAutomaticRetry}>Cancel automatic reconnect</button>
            </div>}
            <div className="v3-actions">
                <button type="button" className="v3-button v3-button-primary" onClick={()=>void end({destination:'reconnect',trigger:'manual-reconnect'})}><RotateCcw size={17} aria-hidden="true"/> Reconnect</button>
                {checkConsole}
                <button type="button" className={button} onClick={()=>void end({destination:'setup'})}>End stream and return to setup</button>
                <button type="button" className={button} onClick={()=>void end()}>End session</button>
            </div>
        </section>}
        {phase==='startFailed'&&<section className="v3-panel v3-start-failure">
            <div role="alert"><h2>Couldn’t start {mode}</h2><p>{startFailureDetails[startupFailure].message}</p></div>
            <div className="v3-actions">
                <button type="button" className={button} onClick={()=>void end()}>Back to {cloud?'library':'consoles'}</button>
                {startFailureDetails[startupFailure].canReturnToSetup&&<button type="button" className={button} onClick={()=>void end({destination:'setup'})}>Back to stream setup</button>}
                {checkConsole}
            </div>
        </section>}
        {phase==='stopping'&&<section className="v3-panel v3-stream-progress">
            <LoaderCircle size={24} aria-hidden="true"/>
            <div><h2 role="status">{pendingReconnect?'Closing the previous Xbox session…':'Waiting for Xbox to end the session…'}</h2>
                {pendingReconnect&&<><p>StreamCloud will reconnect after Xbox confirms the previous session has ended.</p>
                    {pendingReconnect.quality&&<p>Next request: {pendingReconnect.quality.resolution}p · {sessionBitrateLabel(pendingReconnect.quality.bitrate,'Automatic')}</p>}
                    <button type="button" className={button} onClick={()=>{if(phaseRef.current==='stopping')setEndAction({destination:'setup'})}}>Cancel reconnect</button></>}
            </div>
        </section>}
        {phase==='stopFailed'&&<section className="v3-panel v3-start-failure">
            <div role="alert"><h2>Xbox hasn’t confirmed the session ended</h2><p>A previous request may still be pending. Retry to confirm the session has ended.</p></div>
            <div className="v3-actions">
                <button type="button" className="v3-button v3-button-primary" onClick={()=>void end(endAction.current)}>{pendingReconnect?'Retry reconnect':'Retry ending session'}</button>
                {pendingReconnect&&<button type="button" className={button} onClick={()=>void end({destination:'setup'})}>End stream and return to setup</button>}
                {checkConsole}
            </div>
        </section>}
        {phase!=='idle'&&<div className="v3-retained-captures" ref={setCaptureHost}/>}
        {(phase!=='idle'||completedAttempt)&&<StreamDiagnostics {...diagnostics}/>}
        {phase==='starting'&&<div className="v3-actions"><button type="button" className={button} onClick={()=>void end()}>{status==='Waking Xbox'?'Cancel Remote Play':'Cancel and end session'}</button></div>}
        {consoleCheck}
    </main></>
}
