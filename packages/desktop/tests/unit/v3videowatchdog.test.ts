import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MediaStallMonitor} from '../../../player/src/client/lib/mediastall'
import {statsExpired,videoStatsFresh,VisibleVideoWatchdog} from '../../../player/src/client/lib/statsfreshness'

test('rising packet counters and repair traffic cannot hide frozen decoded video',()=>{
    const monitor=new MediaStallMonitor()
    const reports=(second:number,frames:number)=>[
        {id:'primary',frames,bytes:1000+second*400},
        {id:'repair',bytes:100+second*100},
    ]
    for(let second=0;second<15;second++)assert.equal(monitor.sample(second*1000,reports(second,60),true),false)
    assert.equal(monitor.sample(15000,reports(15,60),true),true)
    assert.equal(monitor.sample(16000,reports(16,61),true),false)
})

test('zero decoded frames have a bounded wait even when encoded packets arrive',()=>{
    const monitor=new MediaStallMonitor()
    const report=(second:number)=>[{id:'video',bytes:1000+second*400,frames:0}]
    for(let second=0;second<20;second++)assert.equal(monitor.sample(second*1000,report(second),true),false)
    assert.equal(monitor.sample(20000,report(20),true),true)
    monitor.reset()
    assert.equal(monitor.sample(30000,report(30),true),false)
    assert.equal(monitor.sample(31000,[{id:'video',bytes:30000,frames:1}],true),false)
})

test('reports without a decoded counter can use progress in inbound video bytes',()=>{
    const monitor=new MediaStallMonitor()
    for(let second=0;second<25;second++){
        assert.equal(monitor.sample(second*1000,[{id:'video',bytes:1000+second*1000}],true),false)
    }
    for(let second=25;second<39;second++)assert.equal(monitor.sample(second*1000,[{id:'video',bytes:25000}],true),false)
    assert.equal(monitor.sample(39000,[{id:'video',bytes:25000}],true),true)
})

test('audio-only or transport-only stats expire video independently of the peer statistics',()=>{
    const watchdog=new VisibleVideoWatchdog()
    assert.equal(watchdog.sample(1000,true,true,1000,0,false),undefined)
    assert.equal(watchdog.sample(15999,true,true,15999,0,false),undefined)
    assert.equal(watchdog.sample(16000,true,true,16000,0,false),'media')
    assert.equal(watchdog.sample(16001,true,true,16001,16001,false),undefined)
    assert.equal(watchdog.sample(31001,true,true,16001,16001,false),'stats')
    assert.equal(videoStatsFresh(16002,16001,15999),false)
    assert.equal(videoStatsFresh(16002,16001,16001),true)
    assert.equal(videoStatsFresh(16000,16001,16001),false)
})

test('visibility, transport reconnects, and backwards clocks restart the grace period',()=>{
    const watchdog=new VisibleVideoWatchdog()
    assert.equal(watchdog.sample(1000,true,true,1000,1000,false),undefined)
    watchdog.reset()
    assert.equal(watchdog.sample(40000,true,true,1000,1000,true),undefined)
    assert.equal(watchdog.sample(54000,false,true,1000,1000,true),undefined)
    assert.equal(watchdog.sample(60000,true,true,1000,1000,true),undefined)
    assert.equal(watchdog.sample(1000,true,true,1000,1000,true),undefined)
    assert.equal(watchdog.sample(15999,true,false,1000,1000,true),undefined)
    assert.equal(watchdog.sample(34000,true,true,34000,1000,true),undefined)
    assert.equal(watchdog.sample(49000,true,true,49000,1000,true),'media')
    for(const invalid of [NaN,Infinity,-1,50000])assert.equal(statsExpired(16000,invalid,1000),true)
})
