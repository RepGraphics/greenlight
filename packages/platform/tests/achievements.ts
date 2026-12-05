import assert from 'node:assert/strict'
import AchievementsController from '../src/controller/achievements.js'
import {appRouter} from '../src/trpc.js'

const account={xuid:'1234567890123456',token:{uhs:'42',token:'fixture-token'}}

describe('Xbox achievement history',()=>{
    it('encodes pagination and keeps locked secret details out of the response',async()=>{
        const requests: URL[]=[]
        const achievements=new AchievementsController(async(input,init)=>{
            const request=new Request(input,init)
            const url=new URL(request.url)
            requests.push(url)
            assert.equal(url.origin,'https://achievements.xboxlive.com')
            assert.equal(request.headers.get('authorization'),'XBL3.0 x=42;fixture-token')
            assert.equal(request.headers.get('x-xbl-contract-version'),'2')
            assert.equal(url.searchParams.get('maxItems'),'50')
            if(url.pathname.endsWith('/history/titles')){
                assert.equal(url.searchParams.get('continuationToken'),'cursor+&/')
                return Response.json({titles:[{titleId:1234,name:'Fixture game',earnedAchievements:'2'}],pagingInfo:{continuationToken:'next'}})
            }
            assert.equal(url.searchParams.get('titleid'),'1234')
            return Response.json({achievements:[
                {id:'1',name:'Hidden name',isSecret:true,progressState:'NotStarted',lockedDescription:'Hidden description',rewards:[{type:'Gamerscore',value:'10'}]},
                {id:'2',name:'Unlocked title',isSecret:true,progressState:'Achieved',description:'Earned detail',rewards:[{type:'Gamerscore',value:'20'}]},
            ]})
        })

        const games=await achievements.games({...account,continuationToken:'cursor+&/'})
        assert.equal(games.next,'next')
        assert.equal(games.items[0].titleId,'1234')
        assert.equal(games.items[0].earnedAchievements,2)
        const details=await achievements.details({...account,titleId:'1234'})
        assert.deepEqual(details.items.map(item=>[item.name,item.unlocked,item.gamerscore]),[
            ['Secret achievement',false,undefined],['Unlocked title',true,20],
        ])
        assert.equal(details.items[1].description,'Earned detail')
        assert.equal(JSON.stringify(details).includes('Hidden'),false)
        assert.equal(requests.length,2)
    })

    it('bounds each page and omits invalid entries and oversized cursors',async()=>{
        const titles=Array.from({length:60},(_,i)=>({titleId:i+1,name:`Game ${i+1}`}))
        const achievements=new AchievementsController(async()=>Response.json({
            titles:[{titleId:'invalid',name:'Invalid'},...titles],pagingInfo:{continuationToken:'x'.repeat(4097)},
        }))
        const result=await achievements.games(account)
        assert.equal(result.items.length,49)
        assert.equal(result.items.at(-1)?.titleId,'49')
        assert.equal(result.next,undefined)
    })

    it('looks up artwork from TitleHub without depending on achievement history to include images',async()=>{
        const achievements=new AchievementsController(async(input,init)=>{
            const request=new Request(input,init)
            assert.equal(request.url,'https://titlehub.xboxlive.com/users/xuid(1234567890123456)/titles/titlehistory/decoration/image')
            assert.equal(request.headers.get('authorization'),'XBL3.0 x=42;fixture-token')
            return Response.json({titles:[
                {titleId:1234,displayImage:'http://store-images.microsoft.com/image/title',images:[
                    {type:'Screenshot',url:'https://store-images.microsoft.com/image/screenshot'},
                    {type:'Tile',url:'http://store-images.s-microsoft.com/image/tile'},
                ]},
                {titleId:'1235',images:[{type:'BoxArt',url:'https://store-images.microsoft.com/image/box'}]},
                {titleId:'not-an-id',displayImage:'http://store-images.microsoft.com/image/other'},
                {titleId:'1236',images:null},
            ]})
        })
        assert.deepEqual(await achievements.artwork(account),[
            {titleId:'1234',urls:['http://store-images.microsoft.com/image/title','http://store-images.s-microsoft.com/image/tile']},
            {titleId:'1235',urls:['https://store-images.microsoft.com/image/box']},
        ])
    })

    it('rejects malformed RPC credentials, titles, and cursors',async()=>{
        const caller=appRouter.createCaller({})
        await assert.rejects(caller.achievements_get_games({...account,xuid:'../'}),{code:'BAD_REQUEST'})
        await assert.rejects(caller.achievements_get_artwork({...account,xuid:'../'}),{code:'BAD_REQUEST'})
        await assert.rejects(caller.achievements_get_games({...account,continuationToken:'x'.repeat(4097)}),{code:'BAD_REQUEST'})
        await assert.rejects(caller.achievements_get_games({...account,token:{uhs:'bad',token:'fixture-token'}}),{code:'BAD_REQUEST'})
        await assert.rejects(caller.achievements_get_title({...account,titleId:'1&maxItems=1000'}),{code:'BAD_REQUEST'})
    })

    it('honours cancellation and redacts upstream failures',async()=>{
        let requests=0
        const achievements=new AchievementsController(async()=>{
            requests++
            throw Error('upstream details')
        })
        const controller=new AbortController()
        controller.abort()
        await assert.rejects(achievements.games(account,controller.signal),{name:'AbortError'})
        assert.equal(requests,0)
        await assert.rejects(achievements.games(account),{message:'Xbox achievements are unavailable'})
    })
})
