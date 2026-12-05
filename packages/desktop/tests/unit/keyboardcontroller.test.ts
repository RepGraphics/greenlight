import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bindKeyboardAction, KeyboardControllerInput, MouseStickMotion, mouseKeyboardPreset, normalizeKeyboardController}
    from '../../../player/src/client/lib/input/keyboardcontroller'
import {webSessionInputOptions} from '../../../desktop-v3/renderer/utils/sessionoptions'
import {normalizeStreamPreferences,portableStreamPreferences} from '../../../desktop-v3/shared/streampreferences'
import {snapshotWebSetup} from '../../../desktop-v3/shared/websetup'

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

test('alternate bindings move duplicate inputs between slots and survive a settings backup', () => {
    const original = normalizeKeyboardController(null)
    const dual = bindKeyboardAction(original,'A','Mouse4','alternate')
    assert.equal(dual.bindings.A,'Enter')
    assert.deepEqual(dual.alternateBindings,{A:'Mouse4'})
    const moved = bindKeyboardAction(dual,'X','Mouse4')
    assert.equal(moved.bindings.X,'Mouse4')
    assert.equal(moved.alternateBindings,undefined)
    assert.equal(dual.alternateBindings?.A,'Mouse4')

    const swapped = bindKeyboardAction(dual,'A','KeyY','alternate')
    assert.equal(swapped.bindings.Y,'')
    assert.equal(swapped.alternateBindings?.A,'KeyY')
    assert.deepEqual(bindKeyboardAction(dual,'A','','alternate'),original)
    assert.equal(bindKeyboardAction(dual,'A','Escape','alternate'),dual)
    assert.deepEqual(normalizeKeyboardController({alternateBindings:{A:'Mouse4',B:'Enter',X:'Mouse4',Y:'Escape'}}).alternateBindings,{A:'Mouse4'})

    const saved = normalizeStreamPreferences({keyboardControls:dual})
    assert.deepEqual(normalizeStreamPreferences(JSON.parse(JSON.stringify(portableStreamPreferences(saved)))).keyboardControls,dual)
    assert.equal(new KeyboardControllerInput(dual,()=>undefined).usesMouse,true)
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

test('vertical sensitivity scales the mouse Y axis independently before radial limiting', () => {
    const motion=new MouseStickMotion()
    motion.move(2,2)
    const linked=motion.sample(16,.5,false)
    assert.equal(linked[0],linked[1])
    motion.move(2,2)
    const separate=motion.sample(32,.5,true,1.5)
    assert.equal(separate[0],linked[0])
    assert.ok(Math.abs(separate[1]+3*linked[1])<1e-10)
    motion.move(200,200)
    const limited=motion.sample(48,.5,false,1.5)
    assert.ok(Math.abs(Math.hypot(...limited)-1)<1e-10)
    assert.ok(Math.abs(limited[1]/limited[0]-3)<1e-10)
    assert.deepEqual(motion.sample(64,.5,false,1.5),[0,0])
})

test('axis sensitivity settings normalize and survive backups and saved target setups', () => {
    const legacy=normalizeKeyboardController({sensitivity:.7})
    assert.equal(legacy.sensitivity,.7)
    assert.equal(legacy.verticalSensitivity,undefined)
    assert.equal(normalizeKeyboardController({verticalSensitivity:'1.5'}).verticalSensitivity,undefined)
    assert.equal(normalizeKeyboardController({verticalSensitivity:NaN}).verticalSensitivity,undefined)
    assert.equal(normalizeKeyboardController({verticalSensitivity:0}).verticalSensitivity,.25)
    assert.equal(normalizeKeyboardController({verticalSensitivity:9}).verticalSensitivity,4)
    const saved=normalizeStreamPreferences({keyboardControls:{...mouseKeyboardPreset(),sensitivity:.5,verticalSensitivity:1.5}})
    const restored=normalizeStreamPreferences(JSON.parse(JSON.stringify(portableStreamPreferences(saved))))
    assert.deepEqual(restored.keyboardControls,saved.keyboardControls)
    assert.deepEqual(snapshotWebSetup('home',{keyboardControls:saved.keyboardControls}).keyboardControls,saved.keyboardControls)
    assert.deepEqual(snapshotWebSetup('cloud',{keyboardControls:saved.keyboardControls}).keyboardControls,saved.keyboardControls)
})

test('raw mouse movement is opt-in and survives the settings backup', () => {
    assert.equal(normalizeKeyboardController(null).rawMouse,undefined)
    assert.equal(normalizeKeyboardController({rawMouse:'true'}).rawMouse,undefined)
    const saved=normalizeStreamPreferences({keyboardControls:{...mouseKeyboardPreset(),rawMouse:true}})
    const restored=normalizeStreamPreferences(JSON.parse(JSON.stringify(portableStreamPreferences(saved))))
    assert.equal(restored.keyboardControls.rawMouse,true)
})

test('raw pointer lock falls back on unsupported platforms and respects denial and blur', async () => {
    const windowTarget=new EventTarget()
    const documentTarget=Object.assign(new EventTarget(),{
        hidden:false,hasFocus:()=>true,activeElement:null as unknown,pointerLockElement:null as unknown,
        exitPointerLock:()=>{
            documentTarget.pointerLockElement=null
            documentTarget.dispatchEvent(new Event('pointerlockchange'))
        },
    })
    const requests:Array<PointerLockOptions | undefined>=[]
    let failure='NotSupportedError'
    let releaseRaw:(()=>void)|undefined
    let delayRaw=false
    const surface={
        tabIndex:-1,
        focus:()=>{documentTarget.activeElement=surface},
        requestPointerLock:async(options?:PointerLockOptions)=>{
            requests.push(options)
            if(options?.unadjustedMovement){
                if(delayRaw)await new Promise<void>(resolve=>{releaseRaw=resolve})
                documentTarget.dispatchEvent(new Event('pointerlockerror'))
                throw new DOMException('Raw mouse fixture',failure)
            }
            documentTarget.pointerLockElement=surface
            documentTarget.dispatchEvent(new Event('pointerlockchange'))
        },
    }
    const globals={window:Object.getOwnPropertyDescriptor(globalThis,'window'),document:Object.getOwnPropertyDescriptor(globalThis,'document')}
    Object.defineProperty(globalThis,'window',{value:windowTarget,configurable:true})
    Object.defineProperty(globalThis,'document',{value:documentTarget,configurable:true})
    const input=new KeyboardControllerInput({...mouseKeyboardPreset(),rawMouse:true},()=>surface as unknown as HTMLElement)
    const click=()=>{
        const event=Object.assign(new Event('click'),{button:0})
        Object.defineProperty(event,'target',{value:surface})
        windowTarget.dispatchEvent(event)
    }
    const settle=()=>new Promise(resolve=>setImmediate(resolve))
    input.attach()
    try{
        click()
        await settle()
        assert.deepEqual(requests,[{unadjustedMovement:true},undefined])
        assert.equal(documentTarget.pointerLockElement,surface)
        documentTarget.exitPointerLock()

        requests.length=0
        failure='NotAllowedError'
        click()
        await settle()
        assert.deepEqual(requests,[{unadjustedMovement:true}])
        assert.equal(documentTarget.pointerLockElement,null)

        requests.length=0
        failure='NotSupportedError'
        delayRaw=true
        click()
        windowTarget.dispatchEvent(new Event('blur'))
        releaseRaw?.()
        await settle()
        assert.deepEqual(requests,[{unadjustedMovement:true}])
        assert.equal(documentTarget.pointerLockElement,null)
    }finally{
        input.detach()
        for(const key of ['window','document'] as const){
            if(globals[key])Object.defineProperty(globalThis,key,globals[key]!)
            else Reflect.deleteProperty(globalThis,key)
        }
    }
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
    const input = new KeyboardControllerInput({...preset, bindings, alternateBindings:{A:'Mouse4',LeftUp:'KeyZ',DPadUp:'WheelUp'}}, () => video as unknown as HTMLVideoElement)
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

        emit('keydown',{code:'Enter',key:'Enter'})
        emit('mousedown',{button:4})
        assert.deepEqual([...input.sample(65).buttons],['A'])
        emit('keyup',{code:'Enter',key:'Enter'})
        assert.deepEqual([...input.sample(66).buttons],['A'])
        emit('mouseup',{button:4})
        assert.equal(input.sample(67).buttons.size,0)

        emit('keydown',{code:'KeyW',key:'w'})
        emit('keydown',{code:'KeyZ',key:'z'})
        emit('keyup',{code:'KeyW',key:'w'})
        assert.equal(input.sample(68).axes.LeftThumbYAxis,-1)
        emit('keyup',{code:'KeyZ',key:'z'})
        assert.deepEqual(input.sample(69).axes,{})

        assert.equal(emit('wheel',{deltaY:-1}),false)
        assert.deepEqual([...input.sample(70).buttons],['DPadUp'])
        assert.equal(input.sample(71).buttons.size,0)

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
