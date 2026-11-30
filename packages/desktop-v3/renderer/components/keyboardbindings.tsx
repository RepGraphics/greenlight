import {useEffect, useRef, useState} from 'react'
import {bindKeyboardAction, keyboardActions, mouseKeyboardPreset, normalizeKeyboardController, validControllerBinding,
    type KeyboardAction, type KeyboardController} from '../../../player/src/client/lib/input/keyboardcontroller'
import {keyboardActionLabel} from '../utils/keyboardlabels'

const mouseLabels = ['Left click','Middle click','Right click','Mouse back','Mouse forward']
const showBinding = (code: string) => code.startsWith('Mouse') ? mouseLabels[Number(code.slice(5))]
    : code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z])/g, '$1 $2') || 'Unbound'

export default function KeyboardBindings({value,onChange}: {value: KeyboardController; onChange: (value: KeyboardController) => void}) {
    const [target,setTarget]=useState<KeyboardAction>('A')
    const [listening,setListening]=useState(false)
    const [message,setMessage]=useState('')
    const mouseArea=useRef<HTMLButtonElement>(null)
    const assign=(code:string)=>{
        if (!validControllerBinding(code)) {
            setMessage('That key is reserved or unavailable. Choose another key.')
            return
        }
        onChange(bindKeyboardAction(value,target,code))
        setListening(false)
        setMessage(keyboardActionLabel(target)+' is bound to '+showBinding(code)+'.')
    }
    useEffect(()=>{
        if(!listening)return
        const key=(event:KeyboardEvent)=>{
            event.preventDefault()
            event.stopImmediatePropagation()
            if(event.code==='Escape'){setListening(false);setMessage('Binding cancelled.');return}
            if(!event.repeat&&!event.isComposing&&!event.ctrlKey&&!event.metaKey&&!event.altKey)assign(event.code)
        }
        const wheel=(event:WheelEvent)=>{
            if(!event.deltaY)return
            event.preventDefault()
            assign(event.deltaY<0?'WheelUp':'WheelDown')
        }
        const area=mouseArea.current
        const cancel=()=>setListening(false)
        window.addEventListener('keydown',key,true)
        window.addEventListener('blur',cancel)
        area?.addEventListener('wheel',wheel,{passive:false})
        return()=>{
            window.removeEventListener('keydown',key,true)
            window.removeEventListener('blur',cancel)
            area?.removeEventListener('wheel',wheel)
        }
    },[listening,target,value,onChange])

    return <details className="v3-keyboard-editor" onToggle={event=>{if(!event.currentTarget.open)setListening(false)}}>
        <summary>Keyboard &amp; mouse bindings</summary>
        <div className="v3-keyboard-fields">
            <div className="v3-actions">
                <button className="v3-button v3-button-secondary" type="button" onClick={()=>{onChange(mouseKeyboardPreset());setListening(false);setMessage('WASD and mouse aim preset applied.')}}>Use WASD + mouse preset</button>
                <button className="v3-button v3-button-secondary" type="button" onClick={()=>{onChange(normalizeKeyboardController(null));setListening(false);setMessage('Default keyboard bindings restored.')}}>Reset bindings</button>
            </div>
            <label className="v3-setting">Mouse movement <select className="v3-field" value={value.mouseStick} onChange={event=>onChange({...value,mouseStick:event.target.value as KeyboardController['mouseStick']})}>
                <option value="off">Off</option><option value="right">Right stick</option><option value="left">Left stick</option>
            </select></label>
            {value.mouseStick!=='off'&&<>
                <label className="v3-setting">Mouse sensitivity <input type="range" min=".25" max="4" step=".05" value={value.sensitivity} onChange={event=>onChange({...value,sensitivity:Number(event.target.value)})}/>
                    <output>{value.sensitivity.toFixed(2)}×</output>
                </label>
                <label className="v3-setting"><span><input type="checkbox" checked={value.invertMouseY} onChange={event=>onChange({...value,invertMouseY:event.target.checked})}/> Invert mouse vertical axis</span></label>
            </>}
            <label className="v3-setting">Controller action <select className="v3-field" value={target} onChange={event=>{setTarget(event.target.value as KeyboardAction);setListening(false)}}>
                {keyboardActions.map(action=><option key={action} value={action}>{keyboardActionLabel(action)}</option>)}
            </select></label>
            <div className="v3-actions">
                <button className="v3-button v3-button-primary" type="button" aria-pressed={listening} onClick={()=>{setListening(!listening);setMessage('')}}>{listening?'Cancel capture':'Bind input'}</button>
                <button className="v3-button v3-button-secondary" type="button" onClick={()=>{onChange(bindKeyboardAction(value,target,''));setListening(false);setMessage('Binding cleared.')}}>Unbind selected action</button>
            </div>
            {listening&&<button ref={mouseArea} type="button" className="v3-button v3-button-secondary v3-mouse-capture" onMouseDown={event=>{event.preventDefault();assign('Mouse'+event.button)}}
                onContextMenu={event=>event.preventDefault()}>Click or scroll here to bind the mouse</button>}
            {listening?<p role="status">Press a key or use the mouse capture area. Escape cancels.</p>:message?<p role="status">{message}</p>:null}
            <dl className="v3-keyboard-map">{keyboardActions.map(action=><div key={action}><dt>{keyboardActionLabel(action)}</dt><dd>{showBinding(value.bindings[action])}</dd></div>)}</dl>
        </div>
    </details>
}
