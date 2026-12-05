import {test} from 'node:test'
import assert from 'node:assert/strict'
import {emptyWebSetupPresets,snapshotWebSetup,rememberWebSetup,forgetWebSetup} from '../../../desktop-v3/renderer/utils/websetuppresets'
import {findTargetSetup,normalizeTargetSetups,updateTargetSetup} from '../../../desktop-v3/shared/websetup'

test('default setup remains compatible with existing streaming defaults',()=>{
    const value=snapshotWebSetup('home',null)
    assert.equal(value.resolution,1080);assert.equal(value.bitrate,0)
    assert.equal(value.profile.v3_deadzone,.08);assert.equal(value.volume,1)
    assert.equal(value.touch,'off');assert.equal(value.keyboard,false)
    assert.equal(value.consolePaired,false);assert.equal(value.showStats,true)
})
test('setup presets keep Remote Play and Cloud Gaming independent',()=>{
    const empty=emptyWebSetupPresets()
    const home=rememberWebSetup(empty,'home',{resolution:720,bitrate:4096,consolePaired:true})
    const both=rememberWebSetup(home,'cloud',{resolution:1080,bitrate:8192,touch:'controller'})
    assert.deepEqual(empty,{home:null,cloud:null})
    assert.equal(both.home?.bitrate,4096);assert.equal(both.cloud?.bitrate,8192)
    assert.equal(both.cloud?.touch,'controller')
    assert.equal(forgetWebSetup(both,'home').home,null)
    assert.equal(forgetWebSetup(both,'home').cloud,both.cloud)
})
test('console pairing excludes local input only for Remote Play',()=>{
    const input={consolePaired:true,touch:'direct',keyboard:true}
    const home=snapshotWebSetup('home',input),cloud=snapshotWebSetup('cloud',input)
    assert.equal(home.touch,'off');assert.equal(home.keyboard,false)
    assert.equal(cloud.consolePaired,false);assert.equal(cloud.touch,'direct');assert.equal(cloud.keyboard,true)
})
test('snapshot validates bounds, types and ignores private fields',()=>{
    const value=snapshotWebSetup('home',{resolution:4,bitrate:1025,volume:999,touch:'invalid',profile:{name:'secret',v3_deadzone:99,v3_button_mapping:{A:'2'}},token:'secret',mic:true,muted:true,endpoint:'secret'})
    assert.equal(value.resolution,1080);assert.equal(value.bitrate,0)
    assert.equal(value.volume,1);assert.equal(value.touch,'off')
    assert.equal(value.profile.v3_deadzone,.5)
    assert.equal(value.profile.v3_button_mapping.A,'2')
    assert.equal(JSON.stringify(value).includes('secret'),false)
    assert.equal('mic' in value,false);assert.equal('muted' in value,false)
})
test('saved mappings and filters are snapshots rather than mutable references',()=>{
    const input={profile:{v3_button_mapping:{A:'3'}},filters:{brightness:110}}
    const value=snapshotWebSetup('cloud',input)
    input.profile.v3_button_mapping.A='1';input.filters.brightness=90
    assert.equal(value.profile.v3_button_mapping.A,'3')
    assert.equal(value.filters.brightness,110)
})

import {deviceWebSetup,resolveWebSetup} from '../../../desktop-v3/renderer/utils/websetuppresets'
import {normalizeStreamPreferences,portableStreamPreferences} from '../../../desktop-v3/shared/streampreferences'
test('remembered setups override only the chosen mode while preserving device defaults as fallback',()=>{
    const preferences=normalizeStreamPreferences({resolution:720,bitrate:4096,remoteResolution:1080,remoteBitrate:8192,touch:'direct',keyboard:true,consolePaired:true,preset:'southpaw',muted:true})
    const empty=emptyWebSetupPresets()
    const home=deviceWebSetup('home',preferences)
    assert.equal(home.resolution,1080);assert.equal(home.bitrate,8192)
    assert.equal(home.touch,'off');assert.equal(home.keyboard,false)
    assert.equal(home.profile.v3_swap_sticks,true)
    const cloud=deviceWebSetup('cloud',preferences)
    assert.equal(cloud.resolution,720);assert.equal(cloud.touch,'direct');assert.equal(cloud.keyboard,true)
    assert.equal('muted' in cloud,false)
    const saved=rememberWebSetup(empty,'home',{resolution:720,bitrate:1024})
    assert.equal(resolveWebSetup('home',preferences,saved).bitrate,1024)
    assert.equal(resolveWebSetup('cloud',preferences,saved).bitrate,4096)
    assert.equal(resolveWebSetup('home',preferences,forgetWebSetup(saved,'home')).bitrate,8192)
})

test('saved setups survive a preference round-trip and outrank only the matching target',()=>{
    const home=snapshotWebSetup('home',{resolution:720,bitrate:4096,consolePaired:true,volume:.5})
    let targetSetups=updateTargetSetup([],'home','same-id',home,'  Living Room Xbox  ')
    targetSetups=updateTargetSetup(targetSetups,'cloud','same-id',snapshotWebSetup('cloud',{bitrate:8192,touch:'controller'}),'Orbit Circuit')
    const preferences=normalizeStreamPreferences(JSON.parse(JSON.stringify({bitrate:1024,targetSetups})))
    const remembered=rememberWebSetup(emptyWebSetupPresets(),'home',{bitrate:2048})
    assert.deepEqual(preferences.targetSetups.map(entry=>entry.name),['Orbit Circuit','Living Room Xbox'])
    assert.equal(resolveWebSetup('home',preferences,remembered,'same-id').consolePaired,true)
    assert.equal(resolveWebSetup('home',preferences,remembered,'same-id').volume,.5)
    assert.equal(resolveWebSetup('home',preferences,remembered,'other-id').bitrate,2048)
    assert.equal(resolveWebSetup('cloud',preferences,remembered,'same-id').bitrate,8192)
    assert.equal(resolveWebSetup('cloud',preferences,remembered,'other-id').bitrate,1024)
    const cleared={...preferences,targetSetups:updateTargetSetup(preferences.targetSetups,'home','same-id',null)}
    assert.equal(resolveWebSetup('home',cleared,remembered,'same-id').bitrate,2048)
    assert.equal(resolveWebSetup('cloud',cleared,remembered,'same-id').bitrate,8192)
    assert.equal(cleared.targetSetups[0].name,'Orbit Circuit')
    const backup=JSON.stringify(portableStreamPreferences(preferences))
    for(const value of ['same-id','Orbit Circuit','Living Room Xbox'])assert.equal(backup.includes(value),false)
})

test('target setups are validated, de-duplicated and capped at the newest 100 saves',()=>{
    const setup=snapshotWebSetup('home',{bitrate:1024})
    let entries=normalizeTargetSetups([
        {type:'home',id:'',setup},
        {type:'missing',id:'valid',setup},
        {type:'home',id:'x'.repeat(161),setup},
        {type:'cloud',id:'alpha',setup:{...setup,consolePaired:true,muted:true,mic:true,token:'private-token'}},
        {type:'cloud',id:'alpha',setup:{...setup,bitrate:2048}},
    ])
    assert.equal(entries.length,1)
    assert.equal(entries[0].setup.consolePaired,false)
    assert.equal(entries[0].setup.bitrate,1024)
    assert.equal(entries[0].name,undefined)
    assert.equal(JSON.stringify(entries).includes('private-token'),false)
    assert.equal('muted' in entries[0].setup,false)

    for(let i=0;i<100;i++)entries=updateTargetSetup(entries,'home',String(i),setup)
    assert.equal(entries.length,100)
    assert.equal(entries[0].id,'99')
    assert.equal(findTargetSetup(entries,'cloud','alpha'),undefined)
    entries=updateTargetSetup(entries,'home','30',{...setup,bitrate:2048},'x'.repeat(200))
    assert.equal(entries.length,100)
    assert.equal(entries[0].id,'30')
    assert.equal(entries[0].setup.bitrate,2048)
    assert.equal(entries[0].name,'x'.repeat(128))
})
