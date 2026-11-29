import {useEffect,useRef,useState,type ReactNode} from 'react'
import {WebFullscreen} from '../utils/webfullscreen'

type Controls = {active:boolean;available:boolean;busy:boolean;error:boolean;toggle:()=>Promise<void>}

export default function FullscreenSurface({children}:{children:(controls:Controls)=>ReactNode}){
    const surface=useRef<HTMLDivElement|null>(null)
    const controller=useRef<WebFullscreen|null>(null)
    const [state,setState]=useState({active:false,available:false,busy:false})
    const [error,setError]=useState(false)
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
        setState({...current.state(),busy:true})
        try{await current.toggle()}
        catch{if(controller.current===current)setError(true)}
        finally{if(controller.current===current)setState(current.state())}
    }
    return <div ref={surface} className="web-fullscreen-surface">
        {children({...state,error,toggle})}
    </div>
}
