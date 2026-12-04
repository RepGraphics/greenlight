import {useState} from 'react'
import Head from 'next/head'
import Link from 'next/link'
import {useRouter} from 'next/router'
import {useInfiniteQuery, useQuery} from '@tanstack/react-query'
import {ArrowLeft, ChevronRight, LockKeyhole, RefreshCw, Search, Trophy} from 'lucide-react'
import DashboardLayout from '../components/dashboardlayout'
import GameArt from '../components/gameart'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import useXboxProfile from '../contexts/useXboxProfile'
import {useTRPCClient} from '../utils/trpc'
import {xboxStoreArtwork} from '../../shared/xboxart'
import {achievementGameProgress, gamerscoreCompletion} from '../utils/achievementprogress'

type Account = ReturnType<typeof useXboxProfile>['credentials'] & {xuid: string}
type Page<Item> = {items: Item[]; next?: string}

function nextPage(page: Page<unknown>, _pages: Page<unknown>[], _param: string | undefined, previous: (string | undefined)[]) {
    return previous.includes(page.next) ? undefined : page.next
}

function loadedItems<Item>(pages: Page<Item>[] | undefined, id: (item: Item) => string) {
    const items = new Map<string, Item>()
    for (const page of pages ?? []) {
        for (const item of page.items) items.set(id(item), item)
    }
    return Array.from(items.values())
}

function Refresh({pending, refresh}: {pending: boolean; refresh: () => void}) {
    return <button type="button" onClick={refresh} disabled={pending} className="v3-button v3-button-secondary">
        <RefreshCw size={16} aria-hidden="true"/> Refresh
    </button>
}

function LoadMore({pending, load}: {pending: boolean; load: () => void}) {
    return <button type="button" onClick={load} disabled={pending} className="v3-button v3-button-secondary v3-achievement-more">
        {pending ? 'Loading…' : 'Load more'}
    </button>
}

function Games({account,search,onSearch}: {account: Account;search: string;onSearch: (value: string)=>void}) {
    const client = useTRPCClient()
    const {xuid, ...token} = account
    const {preferences, savePreferences, ready, storageAvailable} = useStreamPreferences()
    const {achievementGamesSort: sort, achievementGamesFilter: progress} = preferences
    const query = useInfiniteQuery({
        queryKey: ['xbox-achievements', token.uhs, xuid],
        queryFn: ({pageParam, signal}) => client.achievements_get_games.query({xuid, token, continuationToken: pageParam}, {signal}),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: nextPage,
        retry: false,
    })
    const artwork = useQuery({
        queryKey: ['xbox-achievement-artwork', token.uhs, xuid],
        queryFn: ({signal}) => client.achievements_get_artwork.query({xuid, token}, {signal}),
        staleTime: 5 * 60 * 1000,
        retry: false,
    })
    const artByTitle = new Map(artwork.data?.map(item => [item.titleId, item.urls]))
    const allGames = loadedItems(query.data?.pages, game => game.titleId)
    const term = search.trim().toLocaleLowerCase()
    const games = allGames.filter(game => game.name.toLocaleLowerCase().includes(term)
        && (progress === 'all' || achievementGameProgress(game) === progress))
    if(sort!=='default')games.sort((a,b)=>{
        const name=a.name.localeCompare(b.name)
        if(sort==='recent')return (b.lastUnlock??0)-(a.lastUnlock??0)||name
        if(sort==='score')return (b.currentGamerscore??-1)-(a.currentGamerscore??-1)||name
        if(sort==='completion')return gamerscoreCompletion(b)-gamerscoreCompletion(a)||name
        return name
    })
    const refresh=()=>{void query.refetch();void artwork.refetch()}

    return <>
        <header className="v3-page-header">
            <h1>Achievements</h1>
            <Refresh pending={query.isFetching || artwork.isFetching} refresh={refresh}/>
        </header>
        {(query.data || query.isFetching) && <div className="v3-filters v3-browse-filters v3-section-spacing">
            <label className="v3-search">
                <Search size={17} aria-hidden="true"/>
                <input className="v3-field" type="search" aria-label="Search loaded games" placeholder="Search loaded games" value={search} onChange={event => onSearch(event.target.value)} maxLength={100}/>
            </label>
            <select className="v3-field" aria-label="Filter achievement games" value={progress} disabled={!ready} onChange={event => {
                const achievementGamesFilter = event.target.value as typeof progress
                void savePreferences(previous => ({...previous, achievementGamesFilter}))
            }}>
                <option value="all">All progress</option><option value="not-started">No unlocks</option><option value="started">In progress</option><option value="complete">Gamerscore complete</option>
            </select>
            <select className="v3-field" aria-label="Sort achievement games" value={sort} disabled={!ready} onChange={event => {
                const achievementGamesSort = event.target.value as typeof sort
                void savePreferences(previous => ({...previous, achievementGamesSort}))
            }}>
                <option value="default">Xbox order</option><option value="name">Title A–Z</option><option value="recent">Last unlock</option><option value="score">Gamerscore earned</option><option value="completion">Gamerscore completion</option>
            </select>
            {(search || progress !== 'all') && <button type="button" className="v3-button v3-button-secondary" onClick={()=>{
                onSearch('')
                if (progress !== 'all') void savePreferences(previous => ({...previous, achievementGamesFilter: 'all'}))
            }}>Clear filters</button>}
        </div>}
        {!storageAvailable && <p className="v3-notice" role="status">Device storage is unavailable. Achievement preferences apply until this window closes.</p>}
        {query.isPending && <p role="status">Loading Xbox achievements…</p>}
        {query.isError && <p className="v3-notice" role="alert">Couldn’t load Xbox achievements. Try again.</p>}
        {query.isSuccess && allGames.length>0&&<p role="status" className="v3-browse-count">{games.length} of {allGames.length} loaded games</p>}
        {query.isSuccess && games.length === 0 && <p className="v3-notice">{search.trim() || progress!=='all' ? 'No matching games on the loaded pages.' : 'No games with achievement history yet.'}</p>}
        <ul className="v3-achievement-grid">
            {games.map(game => {
                const sources = [game.displayImage, ...(artByTitle.get(game.titleId) ?? [])]
                const images = sources.map(url => xboxStoreArtwork(url, 112))
                const max = game.maxGamerscore
                const score = game.currentGamerscore
                return <li key={game.titleId}>
                    <Link className="v3-achievement-tile v3-panel" href={{pathname: '/achievements/', query: {title: game.titleId}}} shallow>
                        <span className="v3-achievement-icon" aria-hidden="true"><GameArt sources={images} revision={artwork.dataUpdatedAt}/></span>
                        <div className="v3-achievement-copy">
                            <h2>{game.name}</h2>
                            {game.earnedAchievements !== undefined && <p>{game.earnedAchievements} unlocked</p>}
                            {score !== undefined && max !== undefined && max > 0 && <div className="v3-achievement-progress">
                                <progress value={Math.min(max, score)} max={max} aria-label="Gamerscore progress"/>
                                <span>{score}/{max} G</span>
                            </div>}
                        </div>
                        <ChevronRight size={18} aria-hidden="true"/>
                    </Link>
                </li>
            })}
        </ul>
        {query.hasNextPage && <LoadMore pending={query.isFetching} load={() => void query.fetchNextPage()}/>}
    </>
}

function GameAchievements({account, title}: {account: Account; title: string}) {
    const client = useTRPCClient()
    const [search,setSearch] = useState('')
    const {preferences, savePreferences, ready, storageAvailable} = useStreamPreferences()
    const {achievementsFilter: filter, achievementsSort: sort} = preferences
    const {xuid, ...token} = account
    const query = useInfiniteQuery({
        queryKey: ['xbox-achievements', token.uhs, xuid, title],
        queryFn: ({pageParam, signal}) => client.achievements_get_title.query({xuid, token, titleId: title, continuationToken: pageParam}, {signal}),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: nextPage,
        retry: false,
    })
    const items = loadedItems(query.data?.pages, item => item.id)
    const term=search.trim().toLocaleLowerCase()
    const visible = items.filter(item => (filter === 'all' || item.unlocked === (filter === 'unlocked'))
        && [item.name, item.description ?? ''].some(text => text.toLocaleLowerCase().includes(term)))
    if(sort!=='default')visible.sort((a,b)=>(sort==='points'?(b.gamerscore??-1)-(a.gamerscore??-1):0)||a.name.localeCompare(b.name))
    const name = items.find(item => item.game)?.game
    const unlocked = items.filter(item => item.unlocked).length

    return <>
        <Link className="v3-achievement-back" href="/achievements/" shallow><ArrowLeft size={17} aria-hidden="true"/> All achievements</Link>
        <header className="v3-page-header">
            <div><h1>{name || 'Game achievements'}</h1>
                {items.length > 0 && <p>{unlocked} of {items.length} loaded achievements unlocked</p>}
            </div>
            <Refresh pending={query.isFetching} refresh={() => void query.refetch()}/>
        </header>
        {items.length > 0 && <div className="v3-collections v3-section-spacing" role="group" aria-label="Filter achievements">
            {(['all', 'unlocked', 'locked'] as const).map(option => <button key={option} type="button" aria-pressed={filter === option} disabled={!ready} onClick={() => {
                void savePreferences(previous => ({...previous, achievementsFilter: option}))
            }}>
                {option.charAt(0).toUpperCase() + option.slice(1)}
            </button>)}
        </div>}
        {items.length>0&&<div className="v3-filters v3-browse-filters v3-section-spacing">
            <label className="v3-search"><Search size={17} aria-hidden="true"/>
                <input className="v3-field" type="search" aria-label="Search achievements" placeholder="Search achievements" value={search} onChange={event=>setSearch(event.target.value)} maxLength={100}/>
            </label>
            <select className="v3-field" aria-label="Sort achievements" value={sort} disabled={!ready} onChange={event => {
                const achievementsSort = event.target.value as typeof sort
                void savePreferences(previous => ({...previous, achievementsSort}))
            }}>
                <option value="default">Xbox order</option><option value="name">Name A–Z</option><option value="points">Gamerscore</option>
            </select>
            {(search || filter !== 'all') && <button type="button" className="v3-button v3-button-secondary" onClick={()=>{
                setSearch('')
                if (filter !== 'all') void savePreferences(previous => ({...previous, achievementsFilter: 'all'}))
            }}>Clear filters</button>}
        </div>}
        {!storageAvailable && <p className="v3-notice" role="status">Device storage is unavailable. Achievement preferences apply until this window closes.</p>}
        {query.isPending && <p role="status">Loading game achievements…</p>}
        {query.isError && <p className="v3-notice" role="alert">Couldn’t load this game’s achievements. Try again.</p>}
        {query.isSuccess && items.length > 0 && (term || filter !== 'all') && <p role="status" className="v3-browse-count">{visible.length} of {items.length} loaded achievements</p>}
        {query.isSuccess && visible.length === 0 && <p className="v3-notice">No matching achievements on the loaded pages.</p>}
        <ul className="v3-achievement-grid">
            {visible.map(item => <li className="v3-achievement-tile v3-panel" key={item.id}>
                <span className="v3-achievement-icon" aria-hidden="true">{item.unlocked ? <Trophy size={22}/> : <LockKeyhole size={22}/>}</span>
                <div className="v3-achievement-copy">
                    <h2>{item.name}</h2>
                    {item.description && <p>{item.description}</p>}
                    <p className={item.unlocked ? 'v3-achievement-unlocked' : undefined}>{item.unlocked ? 'Unlocked' : 'Locked'}{item.gamerscore !== undefined ? ' · ' + item.gamerscore + ' G' : ''}</p>
                </div>
            </li>)}
        </ul>
        {query.hasNextPage && <LoadMore pending={query.isFetching} load={() => void query.fetchNextPage()}/>}
    </>
}

export default function AchievementsPage() {
    const {credentials, signedIn, profile} = useXboxProfile()
    const [search,setSearch] = useState('')
    const router = useRouter()
    const title = typeof router.query.title === 'string' && /^\d{1,10}$/.test(router.query.title) ? router.query.title : undefined
    const account = profile.data ? {...credentials, xuid: profile.data.xuid} : undefined

    return <DashboardLayout onAndroidBack={()=>{
        if (!title) return false
        void router.replace('/achievements/', undefined, {shallow: true})
        return true
    }}>
        <Head><title>StreamCloud V3 — Achievements</title></Head>
        {account ? (title ? <GameAchievements key={title} account={account} title={title}/> : <Games account={account} search={search} onSearch={setSearch}/>) : <>
            <header className="v3-page-header"><h1>Achievements</h1>
                {signedIn && <Refresh pending={profile.isFetching} refresh={() => void profile.refetch()}/>}
            </header>
            {signedIn && profile.isPending && <p role="status">Loading your Xbox profile…</p>}
            {(!signedIn || profile.isError) && <p role="alert" className="v3-notice">Couldn’t load your Xbox profile. {signedIn ? 'Refresh to try again.' : 'Sign in again.'}</p>}
        </>}
    </DashboardLayout>
}
