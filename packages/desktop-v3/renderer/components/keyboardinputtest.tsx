import {useEffect, useId, useRef, useState} from 'react'
import {Crosshair} from 'lucide-react'
import {KeyboardControllerInput, keyboardActions, type KeyboardController} from '../../../player/src/client/lib/input/keyboardcontroller'
import {keyboardActionLabel} from '../utils/keyboardlabels'

const neutral = {buttons: '', leftX: 0, leftY: 0, rightX: 0, rightY: 0}
const captureLabels = {
    idle: 'Click or focus here to test your bindings',
    keyboard: 'Keyboard active',
    ready: 'Keyboard active · Click here to capture the mouse',
    mouse: 'Mouse and keyboard captured',
    denied: 'Couldn’t capture the mouse. Click here to retry.',
    unsupported: 'Keyboard active · Mouse capture is unavailable',
}
const axisValue = (axis: number | undefined) => Math.round((axis ?? 0) * 100) / 100

function StickReadout({label, x, y}: {label: string; x: number; y: number}) {
    return <div className="v3-input-stick" role="group" aria-label={label}>
        <strong>{label}</strong>
        <span className="v3-input-stick-plot" aria-hidden="true">
            <span style={{left: `${50 + x * 43}%`, top: `${50 + y * 43}%`}}/>
        </span>
        <span className="v3-muted">X {x.toFixed(2)} · Y {y.toFixed(2)}</span>
    </div>
}

function InputReadout({bindings}: {bindings: KeyboardController}) {
    const surface = useRef<HTMLDivElement>(null)
    const instructions = useId()
    const [capture, setCapture] = useState<keyof typeof captureLabels>('idle')
    const [current, setCurrent] = useState(neutral)
    const [lastButtons, setLastButtons] = useState('')

    useEffect(() => {
        const element = surface.current
        if (!element) return
        const input = new KeyboardControllerInput(bindings, () => element)
        const isFocused = () => !document.hidden && document.hasFocus() && document.activeElement === element
        const syncCapture = () => {
            if (!isFocused()) setCapture('idle')
            else if (document.pointerLockElement === element) setCapture('mouse')
            else if (!input.usesMouse) setCapture('keyboard')
            else setCapture(typeof element.requestPointerLock === 'function' ? 'ready' : 'unsupported')
        }
        const captureFailed = () => {if (isFocused() && document.pointerLockElement !== element) setCapture('denied')}
        let shown = neutral
        let lastPress = ''
        let frame: number
        const poll = (now: number) => {
            if (input.pending || shown !== neutral) {
                const {buttons, axes} = input.sample(now)
                const next = buttons.size || Object.keys(axes).length ? {
                    buttons: keyboardActions.filter(action => buttons.has(action)).map(keyboardActionLabel).join(' · '),
                    leftX: axisValue(axes.LeftThumbXAxis), leftY: axisValue(axes.LeftThumbYAxis),
                    rightX: axisValue(axes.RightThumbXAxis), rightY: axisValue(axes.RightThumbYAxis),
                } : neutral
                if (next.buttons !== shown.buttons || next.leftX !== shown.leftX || next.leftY !== shown.leftY
                    || next.rightX !== shown.rightX || next.rightY !== shown.rightY) setCurrent(next)
                if (next.buttons && next.buttons !== lastPress) {
                    lastPress = next.buttons
                    setLastButtons(lastPress)
                }
                shown = next
            }
            frame = requestAnimationFrame(poll)
        }
        setCurrent(neutral)
        setLastButtons('')
        input.attach()
        syncCapture()
        frame = requestAnimationFrame(poll)
        element.addEventListener('focus', syncCapture)
        element.addEventListener('blur', syncCapture)
        window.addEventListener('focus', syncCapture)
        window.addEventListener('blur', syncCapture)
        document.addEventListener('visibilitychange', syncCapture)
        document.addEventListener('pointerlockchange', syncCapture)
        document.addEventListener('pointerlockerror', captureFailed)
        return () => {
            cancelAnimationFrame(frame)
            element.removeEventListener('focus', syncCapture)
            element.removeEventListener('blur', syncCapture)
            window.removeEventListener('focus', syncCapture)
            window.removeEventListener('blur', syncCapture)
            document.removeEventListener('visibilitychange', syncCapture)
            document.removeEventListener('pointerlockchange', syncCapture)
            document.removeEventListener('pointerlockerror', captureFailed)
            input.detach()
        }
    }, [bindings])

    return <div className="v3-keyboard-fields">
        <div ref={surface} tabIndex={0} role="group" aria-label="Input test area" aria-describedby={instructions} className="v3-input-test-area"
            onKeyDown={event => {if (event.key === 'Escape') event.currentTarget.blur()}}>
            <Crosshair size={23} aria-hidden="true"/>
            <strong role="status">{captureLabels[capture]}</strong>
            <small id={instructions}>Escape releases the mouse. Tab moves focus out of the test area.</small>
        </div>
        <div className="v3-input-test-readout">
            <StickReadout label="Left stick" x={current.leftX} y={current.leftY}/>
            <StickReadout label="Right stick" x={current.rightX} y={current.rightY}/>
            <dl className="v3-input-button-readout">
                <div><dt>Active buttons</dt><dd>{current.buttons || 'None'}</dd></div>
                <div><dt>Last buttons</dt><dd>{lastButtons || 'None yet'}</dd></div>
            </dl>
        </div>
    </div>
}

export default function KeyboardInputTest({bindings}: {bindings: KeyboardController}) {
    const panel = useRef<HTMLDetailsElement>(null)
    const [open, setOpen] = useState(false)
    useEffect(() => {
        if (open) panel.current?.scrollIntoView({block: 'nearest'})
    }, [open])
    return <details ref={panel} className="v3-keyboard-editor v3-input-test" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Test keyboard &amp; mouse bindings</summary>
        {open && <InputReadout bindings={bindings}/>}
    </details>
}
