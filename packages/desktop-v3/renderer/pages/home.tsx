import {useEffect,useRef,useState} from 'react'
import Head from 'next/head'
import Link from 'next/link'
import {ChevronLeft, ChevronRight, Cloud, History, LayoutGrid, List, Play, RefreshCw, Search, Star} from 'lucide-react'
import DashboardLayout from '../components/dashboardlayout'
import GameArt from '../components/gameart'
import GameDetails from '../components/gamedetails'
import RemotePlay from '../components/remoteplay'
import {useAuth} from '../contexts/AuthContext'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import {useTRPCClient} from '../utils/trpc'
import {AuthAttempt} from '../contexts/authattempt'
import {normalizeCloudTitles,catalogBatches,hydrateCloudTitles,filterCloudTitles,preserveCloudMetadata,type CloudSort,type CloudTitle} from '../utils/cloudlibrary'

import {libraryView,type LibraryView} from '../utils/librarycollections'

const collections = [
    {id: 'all', label: 'All games', Icon: LayoutGrid},
    {id: 'favorites', label: 'Favourites', Icon: Star},
    {id: 'recent', label: 'Recently opened', Icon: History},
] as const

type CatalogLoad = 'initial' | 'refresh' | 'availability'

export default function HomePage(){
    const {getxCloudToken,isAuthenticated,libraryCollections,librarySaveFailed,toggleLibraryFavorite,rememberLibraryTitle,clearLibraryCollection,retryLibrarySave}=useAuth()
    const {preferences,ready:preferencesReady,savePreferences,storageAvailable}=useStreamPreferences()
    const client=useTRPCClient()
    const {token,market,language}=getxCloudToken()
    const [titles,setTitles]=useState<CloudTitle[]>([])
    const [loadingCatalog,setLoadingCatalog]=useState(true)
    const [refreshing,setRefreshing]=useState(false)
    const [failed,setFailed]=useState(false)
    const [metadataFailed,setMetadataFailed]=useState(false)
    const [artworkRevision,setArtworkRevision]=useState(0)
    const [search,setSearch]=useState('')
    const entitledOnly=!preferences.showUnavailable
    const [genre,setGenre]=useState('')
    const [publisher,setPublisher]=useState('')
    const [page,setPage]=useState(0)
    const [view,setView]=useState<LibraryView>('all')
    const [detailsId,setDetailsId]=useState<string|null>(null)
    const [selected,setSelected]=useState<CloudTitle|null>(null)
    const attempts=useRef(new AuthAttempt())
    const catalog=useRef<CloudTitle[]|null>(null)
    const loadedProducts=useRef(new Set<string>())
    const results=useRef<HTMLDivElement>(null)
    const loading=loadingCatalog&&titles.length===0
    const load=async(mode:CatalogLoad,playableOnly=entitledOnly)=>{
        if(!isAuthenticated||!token)return
        const previous=catalog.current
        if(mode==='availability'&&!previous)return
        const attempt=attempts.current.begin()
        const credentials={token,market,language}
        setRefreshing(true)
        setMetadataFailed(false)
        try{
            let items=previous??[]
            if(mode!=='availability'){
                setLoadingCatalog(true)
                setFailed(false)
                if(mode==='refresh')setArtworkRevision(revision=>revision+1)
                items=normalizeCloudTitles(await client.gamepass_get_titles.query(credentials,{signal:attempt.signal}))
                if(!attempt.current())return
                if(previous?.length)items=preserveCloudMetadata(items,previous)
                catalog.current=items
                loadedProducts.current.clear()
                setTitles(items)
                setLoadingCatalog(false)
            }
            // Give playable games priority. Large batches regularly time out
            // on the live catalog, which also contains thousands of unowned games.
            const batches=catalogBatches(items,playableOnly,loadedProducts.current)
            for(let offset=0;offset<batches.length;offset+=3){
                if(!attempt.current())return
                await Promise.all(batches.slice(offset,offset+3).map(async productIds=>{
                    try{
                        const response=await client.gamepass_batch_productids.query({token:credentials,productIds},{signal:attempt.signal})
                        if(!attempt.current())return
                        items=hydrateCloudTitles(items,response)
                        catalog.current=items
                        for(const id of productIds)loadedProducts.current.add(id)
                        setTitles(items)
                    }catch{
                        if(attempt.current())setMetadataFailed(true)
                    }
                }))
            }
        }catch{
            if(attempt.current())setFailed(true)
        }finally{
            if(attempt.current()){setLoadingCatalog(false);setRefreshing(false)}
        }
    }
    useEffect(()=>{
        catalog.current=null;loadedProducts.current.clear()
        setTitles([]);setFailed(false);setMetadataFailed(false);setPage(0);setGenre('');setPublisher('');setDetailsId(null);setSelected(null)
        if(isAuthenticated&&token&&preferencesReady)void load('initial')
        else {setLoadingCatalog(Boolean(isAuthenticated&&token));setRefreshing(false)}
        return()=>attempts.current.cancel()
    },[client,isAuthenticated,token,market,language,preferencesReady])
    const genres=[...new Set(titles.flatMap(title=>title.genres??[]))].sort((a,b)=>a.localeCompare(b))
    const activeGenre=genres.includes(genre)?genre:''
    const publishers=[...new Set(titles.map(title=>title.publisher).filter(Boolean))].sort((a,b)=>a.localeCompare(b))
    const activePublisher=publishers.includes(publisher)?publisher:''
    const visible=libraryView(filterCloudTitles(titles,search,entitledOnly,preferences.librarySort,activeGenre,activePublisher,libraryCollections.recent),libraryCollections,view)
    const pageSize=24
    const lastPage=Math.max(0,Math.ceil(visible.length/pageSize)-1)
    const currentPage=Math.min(page,lastPage)
    const details=titles.find(title=>title.id===detailsId)
    const listLayout=preferences.libraryLayout==='list'
    const featured=view==='all'&&!search.trim()&&!activeGenre&&!activePublisher&&currentPage===0
        ? libraryView(titles,libraryCollections,'recent').find(title=>title.entitled&&title.hero)
            ??titles.find(title=>title.entitled&&title.hero)
        : undefined
    const openStream=(title:CloudTitle)=>{
        if(!token||!title.entitled)return
        rememberLibraryTitle(title.id)
        setDetailsId(null)
        setSelected(title)
    }
    const changePage=(next:number)=>{
        setPage(next)
        results.current?.focus({preventScroll:true})
        results.current?.scrollIntoView({block:'start'})
    }
    const refresh=<button type="button" className="v3-button v3-button-secondary" disabled={!preferencesReady||refreshing||loading} onClick={()=>void load('refresh')}><RefreshCw size={16} aria-hidden="true"/> Refresh</button>
    const filtered=Boolean(search.trim()||activeGenre||activePublisher)
    const emptyHeading=filtered?'No matching games':view==='favorites'?'No favourites yet':view==='recent'?'No recently opened games':'No games available'
    const emptyDescription=filtered?'Change your search or clear the filters.':view==='favorites'?'Select the star on a game to add it here.':view==='recent'?'Games appear here after you open their stream setup.':'Try changing the availability filter.'
    if(selected)return <RemotePlay target={{id:selected.id,name:selected.name,type:'cloud',entitled:selected.entitled}} onExit={()=>setSelected(null)}/>
    return <DashboardLayout>
        <Head><title>Cloud Gaming · StreamCloud V3</title></Head>
        <header className="v3-page-header v3-library-heading">
            <h1>Cloud Gaming</h1>
            {token&&refresh}
        </header>
        {!token?<section className="v3-empty v3-panel">
            <Cloud size={32} aria-hidden="true"/><h2>Cloud Gaming is unavailable</h2>
            <p>Xbox didn’t provide Cloud Gaming access for this sign-in.</p>
            <Link href="/consoles/" className="v3-button v3-button-primary">Open My Consoles</Link>
        </section>:<>
            {featured&&<section className="v3-library-feature" aria-label="Featured game">
                <GameArt src={featured.hero} fallback={featured.cover} lazy={false} revision={artworkRevision}/>
                <div className="v3-library-feature-body">
                    {libraryCollections.recent.includes(featured.id)&&<p className="v3-library-feature-context">Recently opened</p>}
                    <h2>{featured.name}</h2>
                    {featured.genres?.[0]&&<p>{featured.genres[0]}</p>}
                    <div className="v3-actions">
                        <button type="button" className="v3-button v3-button-primary" onClick={()=>openStream(featured)}><Play size={17} aria-hidden="true"/> Open stream setup</button>
                        <button type="button" className="v3-button v3-button-secondary" onClick={()=>setDetailsId(featured.id)}>Game details</button>
                    </div>
                </div>
            </section>}
            <div className="v3-library-tools">
                <div className="v3-collections" role="group" aria-label="Library collections">
                    {collections.map(({id,label,Icon})=><button type="button" key={id} aria-pressed={id===view} onClick={()=>{setView(id);setPage(0)}}><Icon size={17} aria-hidden="true"/>{label}</button>)}
                </div>
                <div className="v3-filters">
                    <label className="v3-search">
                        <Search size={17} aria-hidden="true"/>
                        <input type="search" className="v3-field" maxLength={100} value={search} onChange={event=>{setSearch(event.target.value);setPage(0)}} aria-label="Search games" placeholder="Search library"/>
                    </label>
                    <select className="v3-field" aria-label="Availability" value={entitledOnly?'available':'all'} disabled={!preferencesReady||loadingCatalog} onChange={event=>{
                        const onlyPlayable=event.target.value==='available'
                        void savePreferences(previous=>({...previous,showUnavailable:!onlyPlayable}))
                        setPage(0)
                        void load('availability',onlyPlayable)
                    }}>
                        <option value="available">Playable games</option><option value="all">All availability</option>
                    </select>
                    {genres.length>0&&<select className="v3-field v3-genre-filter" aria-label="Genre" value={activeGenre} onChange={event=>{setGenre(event.target.value);setPage(0)}}>
                        <option value="">All genres</option>
                        {genres.map(name=><option key={name} value={name}>{name}</option>)}
                    </select>}
                    {publishers.length>0&&<select className="v3-field v3-genre-filter" aria-label="Publisher" value={activePublisher} onChange={event=>{setPublisher(event.target.value);setPage(0)}}>
                        <option value="">All publishers</option>
                        {publishers.map(name=><option key={name} value={name}>{name}</option>)}
                    </select>}
                    {view!=='recent'&&<select className="v3-field" aria-label="Sort games" value={preferences.librarySort} disabled={!preferencesReady} onChange={event=>{
                        const librarySort=event.target.value as CloudSort
                        void savePreferences(previous=>({...previous,librarySort}))
                        setPage(0)
                    }}>
                        <option value="az">Title A–Z</option><option value="za">Title Z–A</option><option value="publisher">Publisher A–Z</option><option value="recent">Recently opened</option>
                    </select>}
                    <div className="v3-view-switch" role="group" aria-label="Library layout">
                        <button type="button" aria-label="Cover grid" title="Cover grid" aria-pressed={!listLayout} onClick={()=>savePreferences(previous=>({...previous,libraryLayout:'grid'}))}><LayoutGrid size={17} aria-hidden="true"/></button>
                        <button type="button" aria-label="Compact list" title="Compact list" aria-pressed={listLayout} onClick={()=>savePreferences(previous=>({...previous,libraryLayout:'list'}))}><List size={18} aria-hidden="true"/></button>
                    </div>
                </div>
            </div>
            <div className="v3-library-summary" ref={results} tabIndex={-1} aria-label="Library results">
                <p role="status">{loading?'Loading Xbox catalog…':failed&&!titles.length?'':visible.length+' '+(visible.length===1?'game':'games')+(refreshing?' · Updating catalog…':'')}</p>
                <div className="v3-library-summary-actions">
                    {filtered&&<button type="button" className="v3-text-button" onClick={()=>{setSearch('');setGenre('');setPublisher('');setPage(0)}}>Clear search and filters</button>}
                    {view!=='all'&&libraryCollections[view].length>0&&<button type="button" className="v3-text-button" onClick={()=>{
                        const label=view==='favorites'?'favourites':'recently opened games'
                        if(window.confirm(`Clear your ${label}?`)){clearLibraryCollection(view);setPage(0)}
                    }}>{view==='favorites'?'Clear favourites':'Clear recently opened'}</button>}
                </div>
            </div>
            {!storageAvailable&&<p className="v3-notice" role="status">Library preferences apply until this window closes. Device storage is unavailable.</p>}
            {librarySaveFailed&&<p className="v3-notice" role="alert">Couldn’t save your library collections on this device. <button type="button" className="v3-text-button" onClick={retryLibrarySave}>Retry save</button></p>}
            {failed&&(titles.length?<p className="v3-notice" role="alert">Couldn’t refresh the Xbox catalog. You can still browse the last loaded games.</p>:<section className="v3-empty v3-panel" role="alert"><h2>Couldn’t load the Xbox catalog</h2><p>Check your connection and refresh to try again.</p></section>)}
            {metadataFailed&&!refreshing&&<p role="status" className="v3-notice">Some titles are missing names or artwork. Refresh to try again.</p>}
            {!loading&&!refreshing&&!failed&&visible.length===0&&<section className="v3-empty v3-panel">
                <h2>{emptyHeading}</h2><p>{emptyDescription}</p>
            </section>}
            {loading&&<div className="v3-game-grid" aria-hidden="true">{Array.from({length:4},(_,index)=><div key={index} className="v3-game-skeleton"/>)}</div>}
            <section aria-busy={loading} aria-label="Cloud games" className={listLayout?'v3-game-grid v3-game-list':'v3-game-grid'}>
                {visible.slice(currentPage*pageSize,(currentPage+1)*pageSize).map(title=>{
                    const favorite=libraryCollections.favorites.includes(title.id)
                    return <article key={title.id} className="v3-game-card">
                        <button type="button" className="v3-game-link" aria-label={title.name+' details'} onClick={()=>setDetailsId(title.id)}>
                            <GameArt src={title.cover??title.hero} fallback={title.tile===title.cover?title.hero:title.tile??title.hero} revision={artworkRevision}/>
                            <span className="v3-game-card-body">
                                <strong title={title.name}>{title.name}</strong>
                                {(!title.entitled||title.publisher||title.genres?.[0])&&<small>{title.entitled?title.publisher||title.genres?.[0]:'Cloud access unavailable'}</small>}
                            </span>
                        </button>
                        <div className="v3-game-card-actions">
                            {title.entitled&&<button type="button" className="v3-button v3-card-play" aria-label={'Play '+title.name} onClick={()=>openStream(title)}><Play size={15} aria-hidden="true"/> Play</button>}
                            <button type="button" className="v3-button v3-icon-button v3-favorite" aria-label={title.name+' favourite'} title={favorite?'Remove from favourites':'Add to favourites'} aria-pressed={favorite} onClick={()=>toggleLibraryFavorite(title.id)}><Star size={17} fill={favorite?'currentColor':'none'} aria-hidden="true"/></button>
                        </div>
                    </article>
                })}
            </section>
            {lastPage>0&&<nav aria-label="Game pages" className="v3-pagination">
                <button type="button" className="v3-button v3-button-secondary" disabled={currentPage===0} onClick={()=>changePage(currentPage-1)}><ChevronLeft size={17} aria-hidden="true"/> Previous</button>
                <span>Page {currentPage+1} of {lastPage+1}</span>
                <button type="button" className="v3-button v3-button-secondary" disabled={currentPage===lastPage} onClick={()=>changePage(currentPage+1)}>Next <ChevronRight size={17} aria-hidden="true"/></button>
            </nav>}
            {details&&<GameDetails title={details} favorite={libraryCollections.favorites.includes(details.id)} onClose={()=>setDetailsId(null)} onFavorite={()=>toggleLibraryFavorite(details.id)} onPlay={()=>openStream(details)}/>}
        </>}
    </DashboardLayout>
}
