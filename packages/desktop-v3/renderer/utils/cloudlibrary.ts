import {xboxStoreArtwork} from '../../shared/xboxart'

export interface CloudTitle {
    id:string
    productId:string
    name:string
    publisher:string
    entitled:boolean
    cover?:string
    tile?:string
    hero?:string
    description?:string
    genres?:string[]
}
export type CloudSort = 'az' | 'za' | 'publisher' | 'recent'
const textValue=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):''

function gameImage(value: unknown, width: number) {
    return xboxStoreArtwork((value as {URL?: unknown} | null)?.URL ?? value,width)
}

function genresFrom(value: unknown): string[] {
    if (!Array.isArray(value)) return []
    return [...new Set(value.map(genre => textValue(genre, 64)).filter(Boolean))].slice(0, 8)
}

export function normalizeCloudTitles(response:unknown):CloudTitle[]{
    const envelope=response as {data?:{results?:unknown}}|null
    if(!Array.isArray(envelope?.data?.results))throw Error('Cloud catalog unavailable')
    const seen=new Set<string>()
    const titles:CloudTitle[]=[]
    for(const item of envelope.data.results){
        if(!item||typeof item!=='object'||typeof item.titleId!=='string'||!item.titleId.trim()||item.titleId.length>160||seen.has(item.titleId))continue
        seen.add(item.titleId)
        titles.push({
            id:item.titleId,productId:textValue(item.details?.productId,128).toUpperCase(),
            name:textValue(item.details?.title,160)||textValue(item.title,160)||item.titleId,
            publisher:'',entitled:item.details?.hasEntitlement===true||item.details?.isFreeInStore===true,
        })
    }
    return titles
}
export function catalogBatches(titles:CloudTitle[], playableOnly=false, loaded?:ReadonlySet<string>){
    const ordered=filterCloudTitles(titles,'',playableOnly,'az')
        .sort((a,b)=>Number(b.entitled)-Number(a.entitled))
    const ids=[...new Set(ordered.map(title=>title.productId).filter(id=>id&&!loaded?.has(id)))]
    const batches:string[][]=[]
    for(let offset=0;offset<ids.length;offset+=24)batches.push(ids.slice(offset,offset+24))
    return batches
}
export function hydrateCloudTitles(titles:CloudTitle[],response:unknown):CloudTitle[]{
    const products=(response as {data?:{Products?:unknown}}|null)?.data?.Products
    if(!products||typeof products!=='object'||Array.isArray(products))throw Error('Cloud metadata unavailable')
    const byProduct=new Map<string,Partial<CloudTitle>>()
    const byTitle=new Map<string,Partial<CloudTitle>>()
    for(const [key,value] of Object.entries(products)){
        if(!value||typeof value!=='object')continue
        const item=value as Record<string,unknown>
        const productId=(textValue(item.StoreId,128)||key).toUpperCase()
        const titleId=textValue(item.XCloudTitleId,160).toUpperCase()
        const name=textValue(item.ProductTitle,160),publisher=textValue(item.PublisherName,128)
        const tile=gameImage(item.Image_Tile,360)
        const cover=gameImage(item.Image_Poster,360)??tile
        const hero=gameImage(item.Image_Hero,1200)??gameImage(item.Image_TitledHero,1200)
        const description=textValue(item.ProductDescriptionShort,1200)
        const localizedGenres=genresFrom(item.LocalizedCategories)
        const genres=localizedGenres.length?localizedGenres:genresFrom(item.Categories)
        const metadata={
            ...(name?{name}:{}),
            ...(publisher?{publisher}:{}),
            ...(cover?{cover}:{}),
            ...(tile?{tile}:{}),
            ...(hero?{hero}:{}),
            ...(description?{description}:{}),
            ...(genres.length?{genres}:{}),
        }
        byProduct.set(productId,metadata)
        if(titleId&&!byTitle.has(titleId))byTitle.set(titleId,metadata)
    }
    return titles.map(title=>{
        const metadata=byProduct.get(title.productId.toUpperCase())??byTitle.get(title.id.toUpperCase())
        return metadata?{...title,...metadata}:title
    })
}

export function preserveCloudMetadata(titles: CloudTitle[], previous: CloudTitle[]) {
    const existing = new Map(previous.map(title => [title.id, title]))
    return titles.map(title => {
        const saved = existing.get(title.id)
        if (!saved || saved.productId !== title.productId) return title
        const {name, publisher, cover, tile, hero, description, genres} = saved
        return {...title, name, publisher, cover, tile, hero, description, genres}
    })
}

export function filterCloudTitles(titles:CloudTitle[],search:string,entitledOnly:boolean,sort:CloudSort,genre='',publisher='',recent:readonly string[]=[]){
    const query=search.trim().toLocaleLowerCase()
    const opened=new Map(recent.map((id,index)=>[id,index]))
    return titles.filter(title=>(!entitledOnly||title.entitled)&&(!genre||title.genres?.includes(genre))
        &&(!publisher||title.publisher===publisher)&&[title.name,title.publisher].some(value=>value.toLocaleLowerCase().includes(query)))
        .sort((a,b)=>{
            const byName=(sort==='za'?-1:1)*a.name.localeCompare(b.name)||a.id.localeCompare(b.id)
            if(sort==='publisher')return Number(!a.publisher)-Number(!b.publisher)||a.publisher.localeCompare(b.publisher)||byName
            if(sort==='recent')return (opened.get(a.id)??recent.length)-(opened.get(b.id)??recent.length)||byName
            return byName
        })
}
