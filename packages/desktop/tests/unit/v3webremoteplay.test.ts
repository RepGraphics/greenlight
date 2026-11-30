import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaultStreamOrigin,returnedSessionPath,createRemoteSession,selectStreamCredentials,xboxProvisioningStage,type RemoteRpc} from '../../../desktop-v3/renderer/utils/remotesession'
import {SessionLifecycle} from '../../renderer/lib/sessionlifecycle'
import {startFailureReason} from '../../../desktop-v3/renderer/utils/startfailure'
const host='https://uks.core.gssv-play-prodxhome.xboxlive.com'
const config={id:'console',type:'home' as const,host,language:'en-GB',resolution:720 as const}
const token={token:'test',market:'GB',language:'en-GB'}
const path='/v5/sessions/home/session-1'
const flush=()=>new Promise<void>(resolve=>setImmediate(resolve))
function fixture(){
    const calls:Array<[string,any]>=[]
    let status=204
    const action=(name:string,result:unknown)=>(async(input:any)=>{calls.push([name,input]);return result})
    const rpc:RemoteRpc={
        start:action('start',{sessionPath:path,sessionId:'session-1'}),
        stop:async input=>{calls.push(['stop',input]);return {status}},
        status:action('status',{state:'Provisioned'}),sdp:action('sdp',{exchangeResponse:'{}'}),
        ice:action('ice',{exchangeResponse:'[]'}),connect:action('connect',{}),keepalive:action('keepalive',{})
    }
    return {rpc,calls,setStatus:(value:number)=>{status=value}}
}
test('select only the token-provided default Xbox region and validate returned session paths',()=>{
    assert.equal(defaultStreamOrigin([{isDefault:true,baseUri:host+'/'}]),host)
    assert.throws(()=>defaultStreamOrigin([{isDefault:true,baseUri:'https://example.com'}]))
    assert.throws(()=>defaultStreamOrigin([]))
    assert.throws(()=>defaultStreamOrigin([{isDefault:true,baseUri:host},{isDefault:true,baseUri:host}]))
    assert.equal(returnedSessionPath({sessionPath:path.slice(1)},'home'),path)
    assert.throws(()=>returnedSessionPath({sessionPath:path,sessionId:'wrong'},'home'))
    assert.throws(()=>returnedSessionPath({sessionPath:'/v5/sessions/cloud/a'},'home'))
})
test('web player adapter sends object ICE candidates and routes signaling through the owned session',async()=>{
    const stages:string[]=[]
    const f=fixture(),session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'},stage=>stages.push(stage))
    const id=await session.start(),player=session.player(id)
    assert.equal(player.getSessionId(),'session-1')
    assert.equal(player.getStreamConfig().resolution,720)
    await player.getStreamStatus();await player.sendSDPOffer({type:'offer',sdp:'offer'})
    await player.sendICECandidates([JSON.stringify({candidate:'candidate:1',sdpMid:'0'})])
    await player.sendMSALToken();await player.sendKeepalive();await session.stop(id)
    assert.deepEqual(stages,['sdp','ice'])
    assert.deepEqual(f.calls.map(item=>item[0]),['start','status','sdp','ice','connect','keepalive','stop'])
    assert.deepEqual(f.calls[3][1].candidates,[{candidate:'candidate:1',sdpMid:'0'}])
    assert.equal(f.calls[4][1].refreshToken,'refresh')
    assert.ok(f.calls.slice(1).every(item=>item[1].sessionPath===path))
    assert.throws(()=>player.sendICECandidates(['invalid']))
})
test('desktop session startup leaves the refresh credential in main while web startup requires it',async()=>{
    const f=fixture()
    assert.throws(()=>createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:''}),/start-authorization/)
    const session=createRemoteSession(f.rpc,config,token,{kind:'desktop'})
    await session.player(await session.start()).sendMSALToken()
    assert.equal('refreshToken' in f.calls[0][1],false)
    assert.equal(f.calls[1][1].refreshToken,'')
    await session.stop(path)
})
test('startup errors distinguish recognized failures from unconfirmed provisioning',async()=>{
    const f=fixture()
    const rejection={cause:{code:'TOO_MANY_REQUESTS'}}
    f.rpc.start=async()=>{throw rejection}
    const session=createRemoteSession(f.rpc,config,token,{kind:'desktop'})
    const lifecycle=new SessionLifecycle()
    const reason=new Promise<string>(resolve=>lifecycle.begin({
        start:session.start,stop:session.stop,
        onSession:()=>assert.fail('unexpected session'),
        onError:(_,cause)=>resolve(startFailureReason(cause)),
    }))
    assert.equal(await reason,'start-busy')
    assert.equal(startFailureReason({data:{code:'UNAUTHORIZED'}}),'start-authorization')
    assert.equal(startFailureReason(Error('token or private URL')),'start-unconfirmed')
    assert.equal(await lifecycle.end(),true)
})
test('failed stop retains remote session ownership for explicit retry',async()=>{
    const f=fixture(),session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'}),lifecycle=new SessionLifecycle()
    let owned=''
    lifecycle.begin({start:session.start,stop:session.stop,onSession:id=>{owned=id},onError:()=>assert.fail('unexpected error')})
    await flush();assert.equal(owned,path)
    f.setStatus(503);assert.equal(await lifecycle.end(),false)
    f.setStatus(410);assert.equal(await lifecycle.end(),true)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','stop','stop'])
})

test('ending web Remote Play rejects new signaling and drains pending requests before DELETE',async()=>{
    const f=fixture()
    let release!:()=>void
    f.rpc.connect=async input=>{f.calls.push(['connect',input]);await new Promise<void>(resolve=>{release=resolve})}
    const session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'})
    const first=session.start();assert.equal(session.start(),first)
    const id=await first,player=session.player(id)
    const connecting=player.sendMSALToken()
    await flush()
    const stop=session.stop(id);assert.equal(session.stop(id),stop)
    await assert.rejects(player.sendKeepalive(),/not active/)
    await assert.rejects(player.getStreamStatus(),/not active/)
    assert.throws(()=>session.player(id),/not owned/)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','connect'])
    release();await connecting;await stop
    assert.deepEqual(f.calls.map(item=>item[0]),['start','connect','stop'])
    await assert.rejects(session.start(),/closing/)
})
test('failed in-flight signaling does not prevent remote teardown and failed DELETE stays closed to signaling',async()=>{
    const f=fixture()
    let reject!: (reason:Error)=>void
    f.rpc.sdp=async input=>{f.calls.push(['sdp',input]);await new Promise<void>((_resolve,fail)=>{reject=fail})}
    const session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'}),id=await session.start(),player=session.player(id)
    const pending=player.sendSDPOffer({type:'offer',sdp:'offer'})
    const failure=assert.rejects(pending,/network/)
    await flush();f.setStatus(503)
    const stopping=assert.rejects(session.stop(id),/not acknowledged/)
    reject(Error('network'));await failure;await stopping
    await assert.rejects(player.sendKeepalive(),/not active/)
    f.setStatus(410);await session.stop(id)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','sdp','stop','stop'])
})
test('cannot address an unrelated session even with a syntactically valid path',async()=>{
    const f=fixture(),session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'})
    const id=await session.start()
    assert.throws(()=>session.player('/v5/sessions/home/other'),/not owned/)
    await assert.rejects(session.stop('/v5/sessions/home/other'),/not owned/)
    assert.deepEqual(f.calls.map(item=>item[0]),['start'])
    await session.stop(id)
})

test('cloud launches use cloud credentials and region rather than home credentials',()=>{
    const cloudToken={...token,token:'cloud-token'}
    const cloudHost='https://weu.core.gssv-play-prod.xboxlive.com'
    const regions={home:[{isDefault:true,baseUri:host}],cloud:[{isDefault:true,baseUri:cloudHost}]}
    const target={type:'cloud' as const,id:'title',name:'Game',entitled:true}
    assert.deepEqual(selectStreamCredentials(target,token,cloudToken,regions),{token:cloudToken,host:cloudHost})
    assert.deepEqual(selectStreamCredentials({type:'home',id:'console',name:'Xbox'},token,cloudToken,regions),{token,host})
    assert.throws(()=>selectStreamCredentials({...target,entitled:false},token,cloudToken,regions))
    assert.throws(()=>selectStreamCredentials(target,token,{...cloudToken,token:''},regions))
    assert.throws(()=>selectStreamCredentials(target,token,cloudToken,{...regions,cloud:[]}))
})
test('cloud session adapter reports server queue states and stops its own cloud session',async()=>{
    const cloudPath='/v5/sessions/cloud/game-1'
    const cloudConfig={...config,type:'cloud' as const,id:'title',host:'https://weu.core.gssv-play-prod.xboxlive.com'}
    const f=fixture(),messages:string[]=[]
    f.rpc.start=async input=>{f.calls.push(['start',input]);return {sessionId:'game-1',sessionPath:cloudPath}}
    f.rpc.status=async input=>{f.calls.push(['status',input]);return {state:'WaitingForResources'}}
    const session=createRemoteSession(f.rpc,cloudConfig,token,{kind:'web',refreshToken:'refresh'},message=>messages.push(message))
    const id=await session.start(),player=session.player(id)
    await player.getStreamStatus()
    assert.deepEqual(messages,['queued'])
    assert.equal(player.getStreamConfig().type,'cloud')
    await session.stop(id)
    assert.equal(f.calls.at(-1)?.[1].sessionPath,cloudPath)
    assert.equal(f.calls[0][1].xCloudStreamConfig.id,'title')
})
test('provisioning stages expose only known states and reserve the cloud queue for cloud sessions',()=>{
    assert.equal(xboxProvisioningStage({state:'ReadyToConnect'},'home'),'authorizing')
    assert.equal(xboxProvisioningStage({state:'WaitingForResources'},'home'),'provisioning')
    assert.equal(xboxProvisioningStage({state:'Provisioned'},'home'),null)
    assert.equal(xboxProvisioningStage({state:'secret-token'},'home'),null)
    assert.equal(xboxProvisioningStage(null,'home'),null)
})

test('timed-out signaling drain never races DELETE and retains ownership for retry',async()=>{
    const f=fixture()
    let release!:()=>void
    f.rpc.connect=async input=>{f.calls.push(['connect',input]);await new Promise<void>(resolve=>{release=resolve})}
    const session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'},undefined,{drainMs:1,stopMs:1000})
    const id=await session.start(),player=session.player(id)
    const connecting=player.sendMSALToken()
    await flush()
    await assert.rejects(session.stop(id),/signaling still pending/)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','connect'])
    await assert.rejects(player.sendKeepalive(),/not active/)
    release();await connecting
    await session.stop(id)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','connect','stop'])
})
test('timed-out DELETE stays single flight and late acknowledgement is retained',async()=>{
    const f=fixture()
    let acknowledge!:(value:{status:number})=>void
    f.rpc.stop=async input=>{f.calls.push(['stop',input]);return new Promise(resolve=>{acknowledge=resolve})}
    const session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'},undefined,{drainMs:1000,stopMs:1})
    const id=await session.start()
    await assert.rejects(session.stop(id),/acknowledgement timed out/)
    await assert.rejects(session.stop(id),/acknowledgement timed out/)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','stop'])
    acknowledge({status:204});await flush()
    await session.stop(id)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','stop'])
    await assert.rejects(session.stop('/v5/sessions/home/other'),/not owned/)
})
test('late failed DELETE permits a fresh explicit retry without reopening signaling',async()=>{
    const f=fixture()
    let reject!:(error:Error)=>void
    f.rpc.stop=async input=>{f.calls.push(['stop',input]);return new Promise((_resolve,fail)=>{reject=fail})}
    const session=createRemoteSession(f.rpc,config,token,{kind:'web',refreshToken:'refresh'},undefined,{drainMs:1000,stopMs:1})
    const id=await session.start(),player=session.player(id)
    await assert.rejects(session.stop(id),/acknowledgement timed out/)
    reject(Error('network'));await flush()
    await assert.rejects(player.getStreamStatus(),/not active/)
    f.rpc.stop=async input=>{f.calls.push(['stop',input]);return {status:410}}
    await session.stop(id)
    assert.deepEqual(f.calls.map(item=>item[0]),['start','stop','stop'])
})
