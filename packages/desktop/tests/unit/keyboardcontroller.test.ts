import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bindKeyboardAction, KeyboardControllerInput, MouseStickMotion, mouseKeyboardPreset, normalizeKeyboardController}
    from '../../../player/src/client/lib/input/keyboardcontroller'
import {webSessionInputOptions} from '../../../desktop-v3/renderer/utils/sessionoptions'

test('keyboard remaps are bounded and controller ownership follows the session mode', () => {
    const original = mouseKeyboardPreset()
    assert.equal(original.bindings.RightTrigger, 'Mouse0')
    assert.equal(original.bindings.LeftUp, 'KeyW')
    const mapped = bindKeyboardAction(original,'A','Mouse0')
    assert.equal(mapped.bindings.A,'Mouse0')
    assert.equal(mapped.bindings.RightTrigger,'')
    assert.equal(original.bindings.RightTrigger,'Mouse0')
    assert.equal(normalizeKeyboardController({bindings:{A:'Escape'},sensitivity:100}).bindings.A,'Enter')
    assert.equal(normalizeKeyboardController({sensitivity:100}).sensitivity,4)
    assert.equal(webSessionInputOptions('home',true,true,'controller',true,mapped).keyboardController,undefined)
    assert.equal(webSessionInputOptions('cloud',true,true,'off',true,mapped).keyboardController,mapped)
})

test('relative mouse movement is radial, time-scaled, invertible and returns to centre', () => {
    const motion = new MouseStickMotion()
    motion.move(100, -100)
    const [x,y] = motion.sample(10,1,false)
    assert.ok(Math.abs(x-Math.SQRT1_2)<1e-10)
    assert.ok(Math.abs(y+Math.SQRT1_2)<1e-10)
    assert.equal(motion.pending,true)
    assert.deepEqual(motion.sample(26,1,false),[0,0])
    assert.equal(motion.pending,false)
    motion.move(NaN,3)
    const inverted = motion.sample(42,1,true)
    assert.equal(inverted[0],0)
    assert.ok(inverted[1]<0)
    motion.clear()
    assert.equal(motion.pending,false)
})

test('video focus gates WASD and pointer lock gates mouse triggers and stick motion', async () => {
    const windowTarget = new EventTarget()
    const documentTarget = Object.assign(new EventTarget(), {
        hidden:false, hasFocus:()=>true, activeElement:null as unknown, pointerLockElement:null as unknown,
        exitPointerLock:()=>{
            documentTarget.pointerLockElement=null
            documentTarget.dispatchEvent(new Event('pointerlockchange'))
        },
    })
    const video = {
        tabIndex:-1,
        focus:()=>{documentTarget.activeElement=video},
        requestPointerLock:async()=>{documentTarget.pointerLockElement=video},
    }
    const globals = {window:Object.getOwnPropertyDescriptor(globalThis,'window'),document:Object.getOwnPropertyDescriptor(globalThis,'document')}
    Object.defineProperty(globalThis,'window',{value:windowTarget,configurable:true})
    Object.defineProperty(globalThis,'document',{value:documentTarget,configurable:true})
    const preset = mouseKeyboardPreset()
    const bindings = {...preset.bindings, A:'Enter', B:'NumpadEnter', X:'End', Y:'Numpad1'}
    const input = new KeyboardControllerInput({...preset, bindings}, () => video as unknown as HTMLVideoElement)
    const emit=(name:string,values:Record<string,unknown>)=>{
        const event=Object.assign(new Event(name,{cancelable:true}),values)
        return windowTarget.dispatchEvent(event)
    }
    input.attach()
    try {
        emit('keydown',{code:'KeyW',key:'z'})
        assert.equal(input.pending,false)
        documentTarget.activeElement=video
        assert.equal(emit('keydown',{code:'KeyW',key:'z'}),false)
        emit('keydown',{code:'KeyD',key:'d'})
        const keyboard = input.sample(16).axes
        assert.ok(Math.abs(keyboard.LeftThumbXAxis-Math.SQRT1_2)<1e-10)
        assert.ok(Math.abs(keyboard.LeftThumbYAxis+Math.SQRT1_2)<1e-10)
        emit('keyup',{code:'KeyW',key:'Z'})
        emit('keyup',{code:'KeyD',key:'D'})
        assert.deepEqual(input.sample(32).axes,{})

        // Num Lock can change the label while the physical numpad code stays the same.
        for (const [code,key,button] of [['NumpadEnter','Enter','B'],['Enter','Enter','A'],['Numpad1','End','Y'],['End','End','X']]) {
            emit('keydown',{code,key})
            assert.deepEqual([...input.sample(34).buttons],[button])
            emit('keyup',{code,key})
            assert.equal(input.sample(36).buttons.size,0)
        }

        emit('mousedown',{button:0})
        assert.equal(input.pending,false)
        const click=Object.assign(new Event('click'),{button:0})
        Object.defineProperty(click,'target',{value:video})
        windowTarget.dispatchEvent(click)
        await Promise.resolve()
        assert.equal(documentTarget.pointerLockElement,video)
        emit('mousemove',{movementX:12,movementY:-8})
        emit('mousedown',{button:0})
        emit('mouseup',{button:0})
        const sample = input.sample(48)
        assert.ok(sample.axes.RightThumbXAxis>0 && sample.axes.RightThumbYAxis<0)
        assert.ok(sample.buttons.has('RightTrigger'))
        const release = input.sample(64)
        assert.equal(release.buttons.size,0)
        assert.deepEqual(release.axes,{})

        emit('mousedown',{button:2})
        assert.ok(input.sample(80).buttons.has('LeftTrigger'))
        documentTarget.exitPointerLock()
        assert.ok(input.pending)
        assert.equal(input.sample(96).buttons.size,0)
        assert.equal(input.pending,false)
    } finally {
        input.detach()
        for (const key of ['window','document'] as const) {
            if (globals[key]) Object.defineProperty(globalThis,key,globals[key]!)
            else Reflect.deleteProperty(globalThis,key)
        }
    }
})
