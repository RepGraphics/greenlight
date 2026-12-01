import {test} from 'node:test'
import assert from 'node:assert/strict'
import {normalizeCloudTitles,catalogBatches,hydrateCloudTitles,filterCloudTitles,preserveCloudMetadata} from '../../../desktop-v3/renderer/utils/cloudlibrary'
const row=(titleId:string,productId:string,hasEntitlement=false)=>({titleId,details:{productId,hasEntitlement}})
test('cloud catalog distinguishes empty from malformed responses and drops duplicate identifiers',()=>{
    const titles=normalizeCloudTitles({data:{results:[row('one','A',true),row('one','B'),{titleId:'two',details:{isFreeInStore:true}},row('three','C'),null,{titleId:''}]}})
    assert.deepEqual(titles.map(title=>[title.id,title.entitled]),[['one',true],['two',true],['three',false]])
    assert.deepEqual(normalizeCloudTitles({data:{results:[]}}),[])
    for(const value of [null,{}, {data:{results:{}}}])assert.throws(()=>normalizeCloudTitles(value))
})
test('metadata requests deduplicate product IDs and use batches of at most 24',()=>{
    const titles=normalizeCloudTitles({data:{results:[...Array.from({length:201},(_,i)=>row('title-'+i,'product-'+i)),row('duplicate','product-0'),row('empty','')]}})
    const batches=catalogBatches(titles)
    assert.deepEqual(batches.map(batch=>batch.length),[24,24,24,24,24,24,24,24,9])
    assert.equal(new Set(batches.flat()).size,201)
})
test('metadata prioritizes playable games over thousands of unavailable titles',()=>{
    const titles=normalizeCloudTitles({data:{results:[
        ...Array.from({length:2800},(_,i)=>row('title-'+i,'product-'+i)),row('z-playable','PLAYABLE',true),row('a-playable','DUPLICATE',true),row('unavailable','DUPLICATE'),
    ]}})
    assert.deepEqual(catalogBatches(titles,true),[['DUPLICATE','PLAYABLE']])
    const all=catalogBatches(titles).flat()
    assert.deepEqual(all.slice(0,2),['DUPLICATE','PLAYABLE'])
    assert.equal(all.length,2802)
    const loaded=new Set(['DUPLICATE','PLAYABLE'])
    assert.deepEqual(catalogBatches(titles,true,loaded),[])
    assert.deepEqual(catalogBatches(titles,false,loaded).flat(),all.slice(2))
})
test('metadata hydration preserves entitlement and never introduces undiscovered titles',()=>{
    const titles=normalizeCloudTitles({data:{results:[row('one','A',true),row('two','B')]}})
    const hydrated=hydrateCloudTitles(titles,{data:{Products:{A:{ProductTitle:'Adventure',PublisherName:'Studio',hasEntitlement:false},C:{ProductTitle:'Unknown'}}}})
    assert.deepEqual(hydrated,[{...titles[0],name:'Adventure',publisher:'Studio'},titles[1]])
    assert.equal(titles[0].name,'one')
    assert.throws(()=>hydrateCloudTitles(titles,{data:{Products:[]}}))
})
test('only known Xbox artwork hosts are rendered and rejected art leaves the title playable',()=>{
    const titles=normalizeCloudTitles({data:{results:[row('one','A',true)]}})
    const [game]=hydrateCloudTitles(titles,{data:{Products:{A:{
        ProductTitle:'Adventure',
        ProductDescriptionShort:'A short description',
        Image_Tile:{URL:'https://store-images.s-microsoft.com.example.test/tile'},
        Image_Poster:{URL:'//store-images.s-microsoft.com/poster'},
        Image_Hero:{URL:'http://store-images.s-microsoft.com/hero'},
    }}}})
    assert.equal(game.cover,'https://store-images.s-microsoft.com/poster')
    assert.equal(game.hero,undefined)
    assert.equal(game.description,'A short description')
    assert.equal(game.entitled,true)
})
test('search and sorting respect entitlement and do not mutate the source',()=>{
    const titles=normalizeCloudTitles({data:{results:[row('b','B',true),row('a','A'),row('c','C',true)]}})
    const hydrated=hydrateCloudTitles(titles,{data:{Products:{A:{ProductTitle:'Alpha',PublisherName:'Studio'},B:{ProductTitle:'Beta',PublisherName:'Studio'},C:{ProductTitle:'Charlie'}}}})
    assert.deepEqual(filterCloudTitles(hydrated,' studio ',true,'az').map(title=>title.id),['b'])
    assert.deepEqual(filterCloudTitles(hydrated,'',false,'za').map(title=>title.id),['c','b','a'])
    assert.deepEqual(hydrated.map(title=>title.id),['b','a','c'])
})

test('uses Xbox portrait artwork and localized genres with case-insensitive catalog identifiers',()=>{
    const titles=normalizeCloudTitles({data:{results:[row('forzahorizon5','9nnx1vvr3knq',true),row('halo','')]}})
    const metadata={data:{Products:{
        '9NNX1VVR3KNQ':{
            ProductTitle:'Forza Horizon 5',
            Image_Poster:{URL:'//store-images.s-microsoft.com/image/portrait'},
            Image_Tile:{URL:'//store-images.s-microsoft.com/image/square'},
            Image_TitledHero:{URL:'//store-images.s-microsoft.com/image/hero'},
            LocalizedCategories:['Racing & flying','Racing & flying'],Categories:['Racing'],
        },
        'HALOID':{ProductTitle:'Halo',XCloudTitleId:'HALO',Categories:['Shooter']},
    }}}
    const hydrated=hydrateCloudTitles(titles,metadata)
    assert.equal(hydrated[0].cover,'https://store-images.s-microsoft.com/image/portrait?w=360')
    assert.equal(hydrated[0].tile,'https://store-images.s-microsoft.com/image/square?w=360')
    assert.equal(hydrated[0].hero,'https://store-images.s-microsoft.com/image/hero?w=1200')
    assert.deepEqual(hydrated[0].genres,['Racing & flying'])
    assert.equal(hydrated[1].name,'Halo')
    assert.deepEqual(filterCloudTitles(hydrated,'',false,'az','Shooter').map(title=>title.id),['halo'])

    const updated=normalizeCloudTitles({data:{results:[row('forzahorizon5','9NNX1VVR3KNQ'),row('halo','OTHER')]}})
    const preserved=preserveCloudMetadata(updated,hydrated)
    assert.equal(preserved[0].cover,hydrated[0].cover)
    assert.equal(preserved[0].entitled,false)
    assert.equal(preserved[1].name,'halo')
})
