import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyPortableStreamPreferences,defaultStreamPreferences,normalizeStreamPreferences,portableStreamPreferences,preferredControllerProfile,preferredStreamQuality} from '../../../desktop-v3/shared/streampreferences'
import {availableUpscaleMode,upscaledSize} from '../../../desktop-v3/shared/upscaling'
import {emptyWebSetupPresets,resolveWebSetup} from '../../../desktop-v3/renderer/utils/websetuppresets'

test('console appearance is keyed by account and device and excluded from portable settings', () => {
    const image = 'data:image/webp;base64,UklGRg=='
    const preferences = normalizeStreamPreferences({consoleAppearances: [
        {account:'100',id:'console-1',name:' Living room ',icon:'screen',image},
        {account:'100',id:'console-1',name:'Duplicate',icon:'controller'},
        {account:'200',id:'console-1',name:'Second account',icon:'invalid',image:'https://example.test/image'},
        {account:'invalid',id:'console-2',name:'Invalid'},
    ],profileAppearances:[{account:'100',image}]})
    assert.deepEqual(preferences.consoleAppearances,[
        {account:'100',id:'console-1',name:'Living room',icon:'screen',image},
        {account:'200',id:'console-1',name:'Second account',icon:'console',image:undefined},
    ])
    assert.equal(preferences.profileAppearances.length,1)
    assert.equal('consoleAppearances' in portableStreamPreferences(preferences),false)
    assert.equal('profileAppearances' in portableStreamPreferences(preferences),false)
})

test('pinned consoles keep separate account entries and stay out of portable settings', () => {
    const saved=normalizeStreamPreferences({consolePins:[
        {account:'100',id:'pinned-console',extra:'ignore'},
        {account:'100',id:'pinned-console'},
        {account:'200',id:'pinned-console'},
        {account:'invalid',id:'discard'},
        {account:'100',id:' '},
        {account:'100',id:'a'.repeat(129)},
    ]})
    assert.deepEqual(saved.consolePins,[{account:'100',id:'pinned-console'},{account:'200',id:'pinned-console'}])
    assert.deepEqual(normalizeStreamPreferences(JSON.parse(JSON.stringify(saved))),saved)
    assert.equal('consolePins' in portableStreamPreferences(saved),false)
    assert.equal(JSON.stringify(portableStreamPreferences(saved)).includes('pinned-console'),false)
})

test('the last played console is unique per account and stays local during import and reset', () => {
    const local = normalizeStreamPreferences({
        lastPlayedConsoles: [
            {account:'100',id:'latest-console',token:'discard'},
            {account:'100',id:'older-console'},
            {account:'200',id:'latest-console'},
            {account:'invalid',id:'discard'},
            {account:'200',id:' '.repeat(128)},
        ],
        consolePins: [{account:'100',id:'latest-console'}],
    })
    assert.deepEqual(local.lastPlayedConsoles,[{account:'100',id:'latest-console'},{account:'200',id:'latest-console'}])
    assert.equal(JSON.stringify(portableStreamPreferences(local)).includes('latest-console'),false)

    const imported = normalizeStreamPreferences({resolution:720,lastPlayedConsoles:[{account:'100',id:'imported-console'}]})
    const updated = applyPortableStreamPreferences(imported, local)
    assert.equal(updated.resolution,720)
    assert.deepEqual(updated.lastPlayedConsoles,local.lastPlayedConsoles)
    assert.deepEqual(updated.consolePins,local.consolePins)
    assert.deepEqual(applyPortableStreamPreferences(defaultStreamPreferences, updated).lastPlayedConsoles,local.lastPlayedConsoles)
})

test('video output scales decoded dimensions without changing the requested stream', () => {
    const preferences = normalizeStreamPreferences({resolution:1080,videoUpscale:'4k'})
    assert.equal(preferences.videoUpscale,'4k')
    assert.equal(preferredStreamQuality(preferences,'cloud').resolution,1080)
    assert.deepEqual(upscaledSize(1920,1080,'4k',8192,8192),{width:3840,height:2160})
    assert.deepEqual(upscaledSize(2560,1440,'4k',8192,8192),{width:3840,height:2160})
    assert.deepEqual(upscaledSize(2560,1440,'4k',2560,2160),null)
    assert.deepEqual(upscaledSize(1600,1200,'1440p',8192,8192),{width:1920,height:1440})
    assert.equal(upscaledSize(3840,2160,'1440p',8192,8192),null)
})

test('FSR output targets are persisted in desktop preferences and saved stream setups', () => {
    const preferences = normalizeStreamPreferences({
        resolution: 1080,
        videoUpscale: 'fsr1-4k',
        targetSetups: [{type: 'home', id: 'console', setup: {videoUpscale: 'fsr1-1440p'}}],
    })
    const backup = JSON.parse(JSON.stringify(portableStreamPreferences(preferences)))
    assert.equal(normalizeStreamPreferences(backup).videoUpscale, 'fsr1-4k')
    assert.equal(resolveWebSetup('cloud', preferences, emptyWebSetupPresets()).videoUpscale, 'fsr1-4k')
    assert.equal(resolveWebSetup('home', preferences, emptyWebSetupPresets(), 'console').videoUpscale, 'fsr1-1440p')
    assert.equal(preferredStreamQuality(preferences, 'cloud').resolution, 1080)
    assert.deepEqual(upscaledSize(1920, 1080, 'fsr1-4k', 8192, 8192), {width: 3840, height: 2160})
    assert.deepEqual(upscaledSize(1920, 1080, 'fsr1-1440p', 8192, 8192), {width: 2560, height: 1440})
    assert.equal(availableUpscaleMode('fsr1-4k', true), 'fsr1-4k')
    assert.equal(availableUpscaleMode('fsr1-4k', false), '4k')
    assert.equal(availableUpscaleMode('fsr1-1440p', false), '1440p')
    assert.equal(normalizeStreamPreferences({videoUpscale: 'dlss'}).videoUpscale, 'off')
})

test('stream preferences preserve valid settings and default missing, invalid or unrelated fields',()=>{
    assert.deepEqual(normalizeStreamPreferences(null),defaultStreamPreferences)
    assert.deepEqual(normalizeStreamPreferences({
        resolution:720,bitrate:4096,showStats:false,keyboard:true,preset:'southpaw',deadzone:0,token:'ignored',
    }),{...defaultStreamPreferences,resolution:720,bitrate:4096,showStats:false,keyboard:true,preset:'southpaw',deadzone:0})
    assert.deepEqual(normalizeStreamPreferences({
        resolution:'720',bitrate:4000,showStats:'false',recordSessionHistory:'true',multipleControllers:2,vibration:null,preset:'__proto__',deadzone:2,librarySort:'price',
    }),defaultStreamPreferences)
})

test('new preferences round-trip, apply per-mode quality and preserve explicit controller overrides',()=>{
    const saved=normalizeStreamPreferences({
        resolution:720,bitrate:4096,remoteResolution:1080,remoteBitrate:0,gameLanguage:'en-GB',
        volume:.45,muted:true,videoFilters:{contrast:115},touch:'controller',consolePaired:true,
        preset:'southpaw',invertY:true,swapSticks:false,buttonMapping:{A:'9',B:'99'},
        clipSeconds:180,clipBitrate:6000000,replaySeconds:15,captureAudio:false,libraryLayout:'list',librarySort:'publisher',showUnavailable:true,
        recordSessionHistory:true,startPage:'consoles',
    })
    assert.deepEqual(normalizeStreamPreferences(JSON.parse(JSON.stringify(saved))),saved)
    assert.deepEqual(preferredStreamQuality(saved,'cloud'),{resolution:720,bitrate:4096})
    assert.deepEqual(preferredStreamQuality(saved,'home'),{resolution:1080,bitrate:0})
    const profile=preferredControllerProfile(saved)
    assert.equal(profile.v3_swap_sticks,false)
    assert.equal(profile.v3_invert_y,true)
    assert.equal(profile.v3_button_mapping.A,'9')
    assert.equal(profile.v3_button_mapping.B,'1')
    assert.equal(saved.videoFilters.contrast,115)
    assert.equal(saved.captureAudio,false)
    assert.equal(portableStreamPreferences(saved).librarySort,'publisher')
    assert.equal(portableStreamPreferences(saved).showUnavailable,true)
    assert.equal(saved.recordSessionHistory,true)
    assert.equal(saved.startPage,'consoles')
    assert.equal(portableStreamPreferences(saved).startPage,'consoles')
    for (const startPage of ['cloud', 'consoles', 'friends', 'profile', 'activity']) {
        assert.equal(portableStreamPreferences(normalizeStreamPreferences({startPage})).startPage, startPage)
    }
    assert.equal(normalizeStreamPreferences({startPage:'https://example.com'}).startPage,'cloud')
    assert.equal(normalizeStreamPreferences({startPage:'constructor'}).startPage,'cloud')
    assert.equal(normalizeStreamPreferences({gameLanguage:'arbitrary',volume:4,touch:'bogus',clipSeconds:600,replaySeconds:40}).gameLanguage,'')
})

test('automatic Remote Play reconnect defaults off and preserves an explicit opt-in',()=>{
    assert.equal(defaultStreamPreferences.remoteAutoReconnect,false)
    assert.equal(defaultStreamPreferences.remoteAdaptiveReconnect,false)
    assert.equal(normalizeStreamPreferences({remoteAutoReconnect:'true'}).remoteAutoReconnect,false)
    assert.equal(normalizeStreamPreferences({remoteAdaptiveReconnect:'true'}).remoteAdaptiveReconnect,false)
    const enabled=normalizeStreamPreferences({remoteAutoReconnect:true,remoteAdaptiveReconnect:true})
    assert.equal(normalizeStreamPreferences(JSON.parse(JSON.stringify(enabled))).remoteAutoReconnect,true)
    assert.equal(portableStreamPreferences(enabled).remoteAutoReconnect,true)
    assert.equal(portableStreamPreferences(enabled).remoteAdaptiveReconnect,true)
})

test('keeping the screen awake is opt-in and restores from settings backups', () => {
    assert.equal(defaultStreamPreferences.keepScreenAwake, false)
    assert.equal(normalizeStreamPreferences({keepScreenAwake:'true'}).keepScreenAwake, false)
    const saved = normalizeStreamPreferences({keepScreenAwake:true})
    const restored = normalizeStreamPreferences(JSON.parse(JSON.stringify(portableStreamPreferences(saved))))
    assert.equal(restored.keepScreenAwake, true)
})

test('friends and achievements browse choices restore from settings backups', () => {
    const options = {
        friendsFilter: 'favorites', friendsSort: 'favorites',
        achievementGamesFilter: 'complete', achievementGamesSort: 'completion',
        achievementsFilter: 'locked', achievementsSort: 'points',
    }
    const saved = normalizeStreamPreferences(options)
    assert.deepEqual(saved, {...defaultStreamPreferences, ...options})
    const restored = normalizeStreamPreferences(JSON.parse(JSON.stringify(portableStreamPreferences(saved))))
    assert.deepEqual(restored, saved)
    assert.deepEqual(normalizeStreamPreferences({
        friendsFilter: 'unknown', friendsSort: 'unknown',
        achievementGamesFilter: true, achievementGamesSort: 'unknown',
        achievementsFilter: [], achievementsSort: 'unknown',
    }), defaultStreamPreferences)
})

test('V3 playback shortcuts validate function keys, conflicts and settings backups',()=>{
    assert.deepEqual(defaultStreamPreferences.playbackShortcuts,{controls:'F8',mute:'',fullscreen:'',screenshot:''})
    const preferences=normalizeStreamPreferences({playbackShortcuts:{
        controls:'Escape',mute:'F8',fullscreen:'F9',screenshot:'F7',hud:'F7',
    }})
    assert.deepEqual(preferences.playbackShortcuts,{controls:'F8',mute:'',fullscreen:'F9',screenshot:'F7'})
    const restored=normalizeStreamPreferences(JSON.parse(JSON.stringify(portableStreamPreferences(preferences))))
    assert.deepEqual(restored.playbackShortcuts,preferences.playbackShortcuts)
    assert.equal(normalizeStreamPreferences({playbackShortcuts:{controls:''}}).playbackShortcuts.controls,'')
})
