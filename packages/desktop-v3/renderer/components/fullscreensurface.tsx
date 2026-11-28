import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Maximize, Minimize, SlidersHorizontal} from 'lucide-react'
import {WebFullscreen} from '../utils/webfullscreen'

export default function FullscreenSurface({children, enabled, actions, settings, feedback}: {
    children: ReactNode; enabled: boolean; actions: ReactNode; settings: ReactNode; feedback: ReactNode
}){
    const surface=useRef<HTMLDivElement>(null)
    const controller=useRef<WebFullscreen|null>(null)
    const [state,setState]=useState({active:false,available:false,busy:false})
    const [error,setError]=useState(false)
    const [settingsOpen,setSettingsOpen]=useState(false)
    const settingsButton=useRef<HTMLButtonElement>(null)

    useEffect(()=>{
        if(!surface.current)return
        const current=new WebFullscreen(document,surface.current)
        controller.current=current
        const refresh=()=>setState(current.state())
        document.addEventListener('fullscreenchange',refresh)
        refresh()
        return()=>{
            document.removeEventListener('fullscreenchange',refresh)
            controller.current=null
            current.dispose()
        }
    },[])

    const toggle=async()=>{
        const current=controller.current
        if(!current)return
        setError(false)
        setSettingsOpen(false)
        setState({...current.state(),busy:true})
        try{await current.toggle()}
        catch{if(controller.current===current)setError(true)}
        finally{if(controller.current===current)setState(current.state())}
    }
    const fullscreenLabel=state.active?'Exit fullscreen':'Fullscreen'
    return <div ref={surface} className="web-fullscreen-surface">
        <div className="web-player-stage">{children}</div>
        {(enabled||state.active)&&<div className="web-playback-controls">
            <div className="web-fullscreen-toolbar" role="group" aria-label="Playback controls">
                {enabled&&actions}
                {enabled&&<button ref={settingsButton} type="button" className="v3-button v3-playback-icon" title="Stream settings"
                    aria-label="Stream settings" aria-expanded={settingsOpen} aria-controls="web-stream-settings"
                    onClick={()=>setSettingsOpen(open=>!open)}>
                    <SlidersHorizontal size={19} aria-hidden="true"/>
                </button>}
                <button type="button" className="v3-button v3-playback-icon" title={fullscreenLabel} aria-label={fullscreenLabel}
                    disabled={!state.available||state.busy} aria-pressed={state.active} onClick={()=>void toggle()}>
                    {state.active?<Minimize size={19} aria-hidden="true"/>:<Maximize size={19} aria-hidden="true"/>}
                </button>
            </div>
            {enabled&&feedback}
            {error&&<p role="alert" className="v3-playback-feedback">Fullscreen couldn’t be opened.</p>}
            {enabled&&<div id="web-stream-settings" className="web-stream-settings" hidden={!settingsOpen}
                onKeyDown={event=>{
                    if(event.key==='Escape'&&settingsOpen){event.stopPropagation();setSettingsOpen(false);settingsButton.current?.focus()}
                }}>{settings}</div>}
        </div>}
    </div>
}
