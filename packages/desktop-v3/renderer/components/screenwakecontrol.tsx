import {useEffect,useRef,useState} from 'react'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import {WebScreenWakeLock,type ScreenWakeState} from '../utils/webscreenwakelock'

export default function ScreenWakeControl({playing}:{playing:boolean}){
    const {preferences:{keepScreenAwake},savePreferences,storageAvailable}=useStreamPreferences()
    const controller=useRef<WebScreenWakeLock|null>(null)
    const [supported,setSupported]=useState(false)
    const [state,setState]=useState<ScreenWakeState>('off')
    useEffect(()=>{
        const available=window.isSecureContext&&typeof navigator.wakeLock?.request==='function'
        setSupported(available)
        const nativeVisibility=window.greenlightDesktop?.windowVisibility
        let windowVisible=!nativeVisibility
        let receivedVisibility=false
        const current=new WebScreenWakeLock(available?()=>navigator.wakeLock.request('screen'):undefined,!document.hidden&&windowVisible,setState)
        controller.current=current
        const visibility=()=>{void current.setVisible(!document.hidden&&windowVisible)}
        const unsubscribe=nativeVisibility?.subscribe(visible=>{
            receivedVisibility=true
            windowVisible=visible
            visibility()
        })
        void nativeVisibility?.isVisible().then(visible=>{
            if(receivedVisibility)return
            windowVisible=visible
            visibility()
        }).catch(()=>{})
        document.addEventListener('visibilitychange',visibility)
        return()=>{
            document.removeEventListener('visibilitychange',visibility)
            unsubscribe?.()
            controller.current=null
            current.dispose()
        }
    },[])
    useEffect(()=>{
        void controller.current?.setEnabled(keepScreenAwake&&playing)
    },[keepScreenAwake,playing])
    const button='v3-button v3-button-secondary'
    const status=!supported?'Screen wake lock is unavailable on this device.'
        : !keepScreenAwake?'':!playing?'Screen wake lock starts when video plays.'
        : state==='active'?'Screen wake lock active':state==='requesting'?'Requesting screen wake lock…'
        : state==='paused'?'Screen wake lock paused':state==='failed'?'Wake lock denied or unavailable':''
    return <div className="grid gap-2">
        <div className="v3-actions">
            <button type="button" className={button} disabled={!supported} aria-pressed={keepScreenAwake} onClick={()=>{
                void savePreferences(previous=>({...previous,keepScreenAwake:!previous.keepScreenAwake}))
            }}>{keepScreenAwake?'Allow screen sleep':'Keep screen awake'}</button>
            {keepScreenAwake&&playing&&(state==='paused'||state==='failed')&&<button type="button" className={button} onClick={()=>void controller.current?.retry()}>Retry wake lock</button>}
        </div>
        {status&&<p className="v3-muted" role="status">{status}</p>}
        {!storageAvailable&&<p className="v3-muted" role="status">Device storage is unavailable. This change applies until the window closes.</p>}
    </div>
}
