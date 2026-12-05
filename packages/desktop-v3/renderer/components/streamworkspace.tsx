import {useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject} from 'react'
import {Activity, Camera, Gamepad2, LoaderCircle, Maximize, Mic, Minimize, Monitor, PanelBottomClose, PanelBottomOpen, PanelTop, Settings2, Square, Video, Volume2, VolumeX, X} from 'lucide-react'
import FullscreenSurface from './fullscreensurface'
import ConnectionElapsed from './connectionelapsed'
import {shortcutAction, shortcutKeys, type StreamAction} from '../../../desktop/renderer/lib/streamshortcuts'
import type {PlaybackShortcuts} from '../../shared/streampreferences'
import useAndroidBack from '../hooks/useandroidback'

const sections = [
    {name: 'Playback', icon: Monitor},
    {name: 'Input', icon: Gamepad2},
    {name: 'Captures', icon: Video},
    {name: 'Connection', icon: Activity},
] as const

type Section = typeof sections[number]['name']
type Props = {
    name: string
    mode: string
    status: string
    connectingSince?: number
    muted: boolean
    volume: number
    microphoneActive: boolean
    captureStatus: string
    onMute: () => void
    onVolume: (volume: number) => void
    onGuide?: () => void
    guideUnavailable: boolean
    screenshotReady: boolean
    onScreenshot: () => void
    shortcuts: PlaybackShortcuts
    onEnd: () => void
    tools: Record<Section, ReactNode>
    children: ReactNode
}

const shortcutTitle = (title: string, key: string) => key ? `${title} (${key})` : title
const android = process.env.NEXT_PUBLIC_BUILD_TARGET === 'android'

export default function StreamWorkspace({name,mode,status,connectingSince,muted,volume,microphoneActive,captureStatus,onMute,onVolume,onGuide,guideUnavailable,screenshotReady,onScreenshot,shortcuts,onEnd,tools,children}:Props){
    const [open,setOpen]=useState(false)
    const [showFullscreenBars,setShowFullscreenBars]=useState(false)
    const [section,setSection]=useState<Section>('Playback')
    const toolsId=useId()
    const workspace=useRef<HTMLDivElement>(null)
    const toolsButton=useRef<HTMLButtonElement>(null)
    const muteButton=useRef<HTMLButtonElement>(null)
    const fullscreenButton=useRef<HTMLButtonElement>(null)
    const screenshotButton=useRef<HTMLButtonElement>(null)
    const closeButton=useRef<HTMLButtonElement>(null)
    const connected=status==='Connected'
    const connecting=!connected&&connectingSince!==undefined
    const close=useCallback(()=>{setOpen(false);toolsButton.current?.focus()},[])
    useAndroidBack(()=>{
        if(!open)return false
        close()
        return true
    })
    useEffect(()=>{
        if(!open)return
        const surface=workspace.current
        closeButton.current?.focus()
        const onEscape=(event:KeyboardEvent)=>{
            if(event.key==='Escape'&&!event.defaultPrevented){event.stopPropagation();close()}
        }
        surface?.addEventListener('keydown',onEscape)
        return()=>surface?.removeEventListener('keydown',onEscape)
    },[open,close])
    useEffect(() => {
        const buttons: Partial<Record<StreamAction, RefObject<HTMLButtonElement | null>>> = {
            controls: toolsButton, mute: muteButton, fullscreen: fullscreenButton, screenshot: screenshotButton,
        }
        const onShortcut = (event: KeyboardEvent) => {
            if (!shortcutKeys.includes(event.key) || event.defaultPrevented || event.isComposing || document.hidden || !document.hasFocus()
                || document.pointerLockElement || document.querySelector('dialog[open]')) return
            const {key, repeat, altKey, ctrlKey, metaKey, shiftKey, target} = event
            const editable = target instanceof HTMLElement && (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
            const action = shortcutAction(shortcuts, {key, repeat, altKey, ctrlKey, metaKey, shiftKey, editable})
            const button = action && buttons[action]?.current
            if (!button || button.disabled) return
            event.preventDefault()
            button.click()
        }
        window.addEventListener('keydown', onShortcut)
        return () => window.removeEventListener('keydown', onShortcut)
    }, [shortcuts])
    return <FullscreenSurface enabled={connected}>{fullscreen=>{
        const androidFullscreen=android&&fullscreen.active
        const compact=androidFullscreen&&!showFullscreenBars&&!open
        const toolbarLabel=compact?'Show playback toolbar':'Hide playback toolbar'
        return <div className="v3-playback" data-compact={compact||undefined} ref={workspace}>
        <header className="v3-playback-bar v3-playback-header">
            <div className="v3-playback-identity">
                <span className="v3-playback-icon"><Gamepad2 size={21} aria-hidden="true"/></span>
                <div><p>{mode}</p><h1 title={name}>{name}</h1></div>
            </div>
            <span className="v3-playback-state" data-connected={connected} role="status"><span aria-hidden="true"/>{status}</span>
            <button type="button" className="v3-playback-button v3-playback-end" onClick={onEnd}><Square size={15} aria-hidden="true"/> {connecting?'Cancel connection':'End session'}</button>
        </header>
        <div className="v3-playback-stage">
            <div className="v3-playback-viewport">
                {children}
                {!connected&&<div className="v3-playback-loading" aria-hidden="true"><LoaderCircle size={30}/><span>{status}</span>
                    {connecting&&<ConnectionElapsed startedAt={connectingSince}/>}
                </div>}
            </div>
            <aside className="v3-playback-tools" id={toolsId} aria-label="Stream controls" hidden={!open}>
                <div className="v3-playback-tools-heading"><h2>Stream controls</h2><button ref={closeButton} type="button" className="v3-playback-button" aria-label="Close stream controls" onClick={close}><X size={19} aria-hidden="true"/></button></div>
                <div className="v3-playback-sections" role="group" aria-label="Stream controls section">
                    {sections.map(({name,icon:Icon})=><button type="button" className="v3-playback-button" key={name} aria-pressed={section===name} onClick={()=>setSection(name)}><Icon size={16} aria-hidden="true"/>{name}</button>)}
                </div>
                <div className="v3-playback-tools-body">
                    {sections.map(({name})=><div key={name} className="v3-playback-section" hidden={section!==name}>{tools[name]}</div>)}
                </div>
            </aside>
        </div>
        {(fullscreen.error||guideUnavailable)&&<div className="v3-playback-notices">
            {fullscreen.error&&<p className="v3-playback-notice" role="alert">Couldn’t change fullscreen mode.</p>}
            {guideUnavailable&&<p className="v3-playback-notice" role="status">Connect a controller or enable the on-screen or keyboard controller in Input to open the Xbox guide.</p>}
        </div>}
        <footer className="v3-playback-bar v3-playback-footer">
            <div className="v3-playback-audio">
                <button ref={muteButton} type="button" className="v3-playback-button" title={shortcutTitle(muted?'Unmute':'Mute', shortcuts.mute)} aria-label="Mute" aria-pressed={muted}
                    aria-keyshortcuts={shortcuts.mute||undefined} onClick={onMute}>{muted?<VolumeX size={20} aria-hidden="true"/>:<Volume2 size={20} aria-hidden="true"/>}</button>
                <label><span className="sr-only">Volume</span><input type="range" min="0" max="100" step="1" value={Math.round(volume*100)} onChange={event=>onVolume(Number(event.target.value)/100)}/><span aria-hidden="true">{Math.round(volume*100)}%</span></label>
            </div>
            <div className="v3-playback-indicators">
                {microphoneActive&&<span role="status"><Mic size={16} aria-hidden="true"/> Mic on</span>}
                {captureStatus&&<span role="status"><Video size={16} aria-hidden="true"/> {captureStatus}</span>}
            </div>
            <div className="v3-playback-actions">
                {onGuide&&<button type="button" className="v3-playback-button" title="Xbox guide" aria-label="Xbox guide" disabled={!connected}
                    onClick={onGuide}><PanelTop size={19} aria-hidden="true"/><span>Guide</span></button>}
                <button ref={screenshotButton} type="button" className="v3-playback-button" title={shortcutTitle('Take screenshot', shortcuts.screenshot)} aria-label="Take screenshot"
                    aria-keyshortcuts={shortcuts.screenshot||undefined} disabled={!connected||!screenshotReady} onClick={()=>{
                    onScreenshot()
                    setSection('Captures')
                    if(open)closeButton.current?.focus()
                    else setOpen(true)
                }}><Camera size={19} aria-hidden="true"/></button>
                <button ref={fullscreenButton} type="button" className="v3-playback-button" title={fullscreen.available?shortcutTitle(fullscreen.active?'Exit fullscreen':'Fullscreen', shortcuts.fullscreen):'Fullscreen unavailable'}
                    aria-label={fullscreen.active?'Exit fullscreen':'Fullscreen'} aria-pressed={fullscreen.active} aria-keyshortcuts={shortcuts.fullscreen||undefined} disabled={!fullscreen.available||fullscreen.busy}
                    onClick={event=>{
                        event.currentTarget.blur()
                        if(!fullscreen.active)setShowFullscreenBars(false)
                        void fullscreen.toggle()
                    }}>{fullscreen.active?<Minimize size={19} aria-hidden="true"/>:<Maximize size={19} aria-hidden="true"/>}</button>
                <button ref={toolsButton} type="button" className="v3-playback-button" title={shortcutTitle('Stream controls', shortcuts.controls)} aria-label="Stream controls"
                    aria-controls={toolsId} aria-expanded={open} aria-keyshortcuts={shortcuts.controls||undefined} onClick={()=>open?close():setOpen(true)}><Settings2 size={19} aria-hidden="true"/><span>Controls</span></button>
                {androidFullscreen&&<button type="button" className="v3-playback-button v3-playback-toolbar-toggle"
                    aria-label={toolbarLabel} title={toolbarLabel} aria-expanded={!compact} onClick={()=>{
                        setShowFullscreenBars(compact)
                        setOpen(false)
                    }}>{compact?<PanelBottomOpen size={21} aria-hidden="true"/>:<PanelBottomClose size={21} aria-hidden="true"/>}</button>}
            </div>
        </footer>
    </div>}}</FullscreenSurface>
}
