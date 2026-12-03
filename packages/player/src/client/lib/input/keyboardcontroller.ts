import {isEditableGamepadTarget, KeyboardGamepadState} from './keyboardstate'

export const keyboardActions = [
    'A','B','X','Y','LeftShoulder','RightShoulder','LeftTrigger','RightTrigger','LeftThumb','RightThumb',
    'DPadUp','DPadDown','DPadLeft','DPadRight','Menu','View','Nexus',
    'LeftUp','LeftDown','LeftLeft','LeftRight','RightUp','RightDown','RightLeft','RightRight',
] as const
export type KeyboardAction = typeof keyboardActions[number]
export type KeyboardBindingSlot = 'primary' | 'alternate'
export type KeyboardController = {
    bindings: Record<KeyboardAction, string>
    alternateBindings?: Partial<Record<KeyboardAction, string>>
    mouseStick: 'off' | 'right' | 'left'
    sensitivity: number
    verticalSensitivity?: number
    invertMouseY: boolean
    rawMouse?: boolean
}
const defaultBindings: KeyboardController['bindings'] = {
    A:'Enter',B:'Backspace',X:'KeyX',Y:'KeyY',LeftShoulder:'BracketLeft',RightShoulder:'BracketRight',
    LeftTrigger:'Minus',RightTrigger:'Equal',LeftThumb:'KeyL',RightThumb:'KeyR',
    DPadUp:'ArrowUp',DPadDown:'ArrowDown',DPadLeft:'ArrowLeft',DPadRight:'ArrowRight',Menu:'KeyM',View:'KeyV',Nexus:'KeyN',
    LeftUp:'KeyW',LeftDown:'KeyS',LeftLeft:'KeyA',LeftRight:'KeyD',RightUp:'KeyI',RightDown:'KeyK',RightLeft:'KeyJ',RightRight:'KeyO',
}
const bindingPattern = /^(?:Key[A-Z]|Digit[0-9]|Numpad(?:[0-9]|Add|Subtract|Multiply|Divide|Decimal|Enter)|Mouse[0-4]|Wheel(?:Up|Down)|Arrow(?:Up|Down|Left|Right)|Space|Enter|Backspace|Shift(?:Left|Right)|Bracket(?:Left|Right)|Backquote|Backslash|Slash|Minus|Equal|Semicolon|Quote|Comma|Period|Insert|Delete|Home|End|PageUp|PageDown|CapsLock)$/
export const validControllerBinding = (value: unknown): value is string => typeof value === 'string' && bindingPattern.test(value)
const normalizeSensitivity = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.min(4, Math.max(.25, value)) : undefined

export function normalizeKeyboardController(value: unknown): KeyboardController {
    const input = value && typeof value === 'object' ? value as Partial<KeyboardController> : {}
    const verticalSensitivity = normalizeSensitivity(input.verticalSensitivity)
    const bindings = {...defaultBindings}
    for (const action of keyboardActions) {
        const code = input.bindings?.[action]
        if (code === '' || validControllerBinding(code)) bindings[action] = code
    }
    const used = new Set(Object.values(bindings))
    const alternateBindings: KeyboardController['alternateBindings'] = {}
    for (const action of keyboardActions) {
        const code = input.alternateBindings?.[action]
        if (!validControllerBinding(code) || used.has(code)) continue
        alternateBindings[action] = code
        used.add(code)
    }
    return {
        bindings, mouseStick: input.mouseStick === 'left' || input.mouseStick === 'right' ? input.mouseStick : 'off',
        ...(Object.keys(alternateBindings).length ? {alternateBindings} : {}),
        sensitivity: normalizeSensitivity(input.sensitivity) ?? 1,
        ...(verticalSensitivity !== undefined ? {verticalSensitivity} : {}),
        invertMouseY: input.invertMouseY === true,
        ...(input.rawMouse === true ? {rawMouse:true} : {}),
    }
}

export const mouseKeyboardPreset = () => normalizeKeyboardController({
    bindings: {A:'Space',B:'KeyC',X:'KeyR',Y:'KeyQ',LeftTrigger:'Mouse2',RightTrigger:'Mouse0',LeftThumb:'ShiftLeft',RightThumb:'Mouse1'},
    mouseStick:'right',
})

export function bindKeyboardAction(settings: KeyboardController, action: KeyboardAction, code: string, slot: KeyboardBindingSlot = 'primary') {
    if (code !== '' && !validControllerBinding(code)) return settings
    const {bindings: primary, alternateBindings: alternate, ...options} = settings
    const bindings = {...primary}
    const alternateBindings = {...alternate}
    if (code) for (const target of keyboardActions) {
        if (bindings[target] === code) bindings[target] = ''
        if (alternateBindings[target] === code) delete alternateBindings[target]
    }
    if (slot === 'primary') bindings[action] = code
    else if (code) alternateBindings[action] = code
    else delete alternateBindings[action]
    return {...options, bindings, ...(Object.keys(alternateBindings).length ? {alternateBindings} : {})}
}

export function controllerVector(x: number, y: number) {
    const scale = Math.max(1, Math.hypot(x, y))
    return [x / scale, y / scale] as const
}

export class MouseStickMotion {
    private x = 0
    private y = 0
    private previous: number | undefined
    private moving = false
    get pending() { return this.moving || this.x !== 0 || this.y !== 0 }
    move(x: number, y: number) {
        if (Number.isFinite(x)) this.x = Math.max(-4096, Math.min(4096, this.x + x))
        if (Number.isFinite(y)) this.y = Math.max(-4096, Math.min(4096, this.y + y))
    }
    sample(now: number, sensitivity: number, invert: boolean, verticalSensitivity = sensitivity) {
        const elapsed = Math.min(40, Math.max(8, this.previous === undefined ? 16 : now - this.previous))
        this.previous = now
        const frameScale = elapsed * 1.4
        const vector = controllerVector(this.x * (sensitivity / frameScale), this.y * (verticalSensitivity / frameScale) * (invert ? -1 : 1))
        this.moving = this.x !== 0 || this.y !== 0
        this.x = 0
        this.y = 0
        return vector
    }
    clear() { this.x = 0; this.y = 0; this.previous = undefined; this.moving = false }
}

const mouseOwners = new WeakMap<HTMLElement, KeyboardControllerInput>()

export class KeyboardControllerInput {
    private readonly state = new KeyboardGamepadState('code')
    private readonly motion = new MouseStickMotion()
    private lockedSurface?: HTMLElement
    private generation = 0
    private requested = false
    private requestingRaw = false
    private releaseFrame = false
    private readonly mapping: Record<string, string | readonly string[]>
    readonly usesMouse: boolean

    constructor(private readonly options: KeyboardController, private readonly surface: () => HTMLElement | undefined) {
        this.mapping = {...options.bindings}
        for (const action of keyboardActions) {
            const alternate = options.alternateBindings?.[action]
            if (alternate) this.mapping[action] = [options.bindings[action], alternate]
        }
        this.usesMouse = options.mouseStick !== 'off' || Object.values(this.mapping).flat().some(code => /^(?:Mouse|Wheel)/.test(code))
    }

    get pending() { return this.state.pending || this.motion.pending || this.releaseFrame }

    private focus = () => Boolean(!document.hidden && document.hasFocus() && this.surface() === document.activeElement)
    private ownsLock = () => Boolean(this.lockedSurface && document.pointerLockElement === this.lockedSurface && mouseOwners.get(this.lockedSurface) === this)
    private clear = () => {
        this.releaseFrame ||= this.pending
        this.state.clear()
        this.motion.clear()
    }
    private unlock = () => {
        this.generation++
        this.requested = false
        this.requestingRaw = false
        this.clear()
        if (this.ownsLock()) document.exitPointerLock()
    }
    private clickSurface = async (event: MouseEvent) => {
        const surface = this.surface()
        if (event.button !== 0 || !surface || event.target !== surface || document.hidden || !document.hasFocus()) return
        surface.tabIndex = 0
        surface.focus({preventScroll: true})
        if (!this.usesMouse || this.requested || document.pointerLockElement) return
        this.lockedSurface = surface
        mouseOwners.set(surface, this)
        const generation = ++this.generation
        this.requested = true
        try {
            if (this.options.rawMouse && this.options.mouseStick !== 'off') {
                this.requestingRaw = true
                try {
                    await surface.requestPointerLock({unadjustedMovement:true})
                } catch (error) {
                    if (generation !== this.generation) return
                    if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error
                    await surface.requestPointerLock()
                }
            } else await surface.requestPointerLock()
            const owner = mouseOwners.get(surface)
            if (generation !== this.generation && document.pointerLockElement === surface && !owner?.requested) document.exitPointerLock()
        } catch {
            if (generation === this.generation) this.unlock()
        } finally {
            if (generation === this.generation) this.requestingRaw = false
        }
    }
    private onLockChange = () => { if (this.requested && !this.ownsLock()) this.unlock() }
    // The raw request can emit an error before rejecting with NotSupportedError.
    private onLockError = () => { if (!this.requestingRaw) this.onLockChange() }
    private onVisibility = () => { if (document.hidden) this.unlock() }
    private onFocusOut = (event: FocusEvent) => { if (event.target === this.surface()) this.unlock() }
    private down = (event: KeyboardEvent) => {
        if (this.focus() && this.state.press(event, this.mapping, isEditableGamepadTarget(event.target))) event.preventDefault()
    }
    private up = (event: KeyboardEvent) => { if (this.state.release(event)) event.preventDefault() }
    private mouseMove = (event: MouseEvent) => {
        if (this.ownsLock() && this.focus() && this.options.mouseStick !== 'off') this.motion.move(event.movementX, event.movementY)
    }
    private mouseButton = (event: MouseEvent) => {
        if (!this.ownsLock() || !this.focus()) return
        const code = 'Mouse' + event.button
        if (event.type === 'mousedown') this.state.press({key: code, code}, this.mapping)
        else this.state.release({key: code, code})
        event.preventDefault()
    }
    private wheel = (event: WheelEvent) => {
        if (!this.ownsLock() || !this.focus() || !event.deltaY) return
        const code = event.deltaY < 0 ? 'WheelUp' : 'WheelDown'
        if (this.state.press({key: code, code}, this.mapping)) {
            this.state.release({key: code, code})
            event.preventDefault()
        }
    }
    private context = (event: MouseEvent) => { if (this.ownsLock()) event.preventDefault() }

    attach() {
        window.addEventListener('click', this.clickSurface)
        window.addEventListener('keydown', this.down)
        window.addEventListener('keyup', this.up)
        window.addEventListener('blur', this.unlock)
        window.addEventListener('focusout', this.onFocusOut)
        document.addEventListener('visibilitychange', this.onVisibility)
        if (!this.usesMouse) return
        document.addEventListener('pointerlockchange', this.onLockChange)
        document.addEventListener('pointerlockerror', this.onLockError)
        window.addEventListener('mousemove', this.mouseMove)
        window.addEventListener('mousedown', this.mouseButton)
        window.addEventListener('mouseup', this.mouseButton)
        window.addEventListener('wheel', this.wheel, {passive: false})
        window.addEventListener('contextmenu', this.context)
    }

    detach() {
        this.unlock()
        if (this.lockedSurface && mouseOwners.get(this.lockedSurface) === this) mouseOwners.delete(this.lockedSurface)
        window.removeEventListener('click', this.clickSurface)
        window.removeEventListener('keydown', this.down)
        window.removeEventListener('keyup', this.up)
        window.removeEventListener('blur', this.unlock)
        window.removeEventListener('focusout', this.onFocusOut)
        document.removeEventListener('visibilitychange', this.onVisibility)
        if (!this.usesMouse) return
        document.removeEventListener('pointerlockchange', this.onLockChange)
        document.removeEventListener('pointerlockerror', this.onLockError)
        window.removeEventListener('mousemove', this.mouseMove)
        window.removeEventListener('mousedown', this.mouseButton)
        window.removeEventListener('mouseup', this.mouseButton)
        window.removeEventListener('wheel', this.wheel)
        window.removeEventListener('contextmenu', this.context)
    }

    sample(now: number) {
        const held = new Set(this.state.read())
        const axes: Record<string, number> = {}
        const mouse = this.motion.sample(now, this.options.sensitivity, this.options.invertMouseY, this.options.verticalSensitivity)
        for (const side of ['Left', 'Right']) {
            const on = (direction: string) => Number(held.delete(side + direction))
            const x = on('Right') - on('Left')
            const y = on('Down') - on('Up')
            const [mx,my] = this.options.mouseStick === side.toLowerCase() ? mouse : [0,0]
            const vector = controllerVector(x + mx,y + my)
            if (vector[0] || vector[1]) {
                axes[side + 'ThumbXAxis'] = vector[0]
                axes[side + 'ThumbYAxis'] = vector[1]
            }
        }
        this.releaseFrame = false
        return {buttons: held, axes}
    }
}
