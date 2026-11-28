import {useState} from 'react'
import Head from 'next/head'
import Link from 'next/link'
import {useRouter} from 'next/router'
import {useInfiniteQuery} from '@tanstack/react-query'
import {ArrowLeft, ChevronRight, LockKeyhole, RefreshCw, Search, Trophy} from 'lucide-react'
import DashboardLayout from '../components/dashboardlayout'
import useXboxProfile from '../contexts/useXboxProfile'
import {useTRPCClient} from '../utils/trpc'
import {xboxImage} from '../../shared/xboxart'

type Account = ReturnType<typeof useXboxProfile>['credentials'] & {xuid: string}
type Page<Item> = {items: Item[]; next?: string}
type Filter = 'all' | 'unlocked' | 'locked'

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

function Games({account}: {account: Account}) {
    const client = useTRPCClient()
    const [search, setSearch] = useState('')
    const {xuid, ...token} = account
    const query = useInfiniteQuery({
        queryKey: ['xbox-achievements', token.uhs, xuid],
        queryFn: ({pageParam, signal}) => client.achievements_get_games.query({xuid, token, continuationToken: pageParam}, {signal}),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: nextPage,
        retry: false,
    })
    const games = loadedItems(query.data?.pages, game => game.titleId).filter(game => game.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))

    return <>
        <header className="v3-page-header">
            <h1>Achievements</h1>
            <Refresh pending={query.isFetching} refresh={() => void query.refetch()}/>
        </header>
        {(query.data || query.isFetching) && <label className="v3-search v3-section-spacing">
            <Search size={17} aria-hidden="true"/>
            <input className="v3-field" type="search" aria-label="Search loaded games" placeholder="Search loaded games" value={search} onChange={event => setSearch(event.target.value)} maxLength={100}/>
        </label>}
        {query.isPending && <p role="status">Loading Xbox achievements…</p>}
        {query.isError && <p className="v3-notice" role="alert">Couldn’t load Xbox achievements. Try again.</p>}
        {query.isSuccess && games.length === 0 && <p className="v3-notice">{search.trim() ? 'No matching games on the loaded pages.' : 'No games with achievement history yet.'}</p>}
        <ul className="v3-achievement-grid">
            {games.map(game => {
                const image = xboxImage(game.displayImage)
                const max = game.maxGamerscore
                const score = game.currentGamerscore
                return <li key={game.titleId}>
                    <Link className="v3-achievement-tile v3-panel" href={{pathname: '/achievements/', query: {title: game.titleId}}} shallow>
                        <span className="v3-achievement-icon" aria-hidden="true">
                            <Trophy size={23}/>
                            {image && <img src={image} alt="" referrerPolicy="no-referrer" loading="lazy" onError={event => {event.currentTarget.hidden = true}}/>}
                        </span>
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
    const [filter, setFilter] = useState<Filter>('all')
    const {xuid, ...token} = account
    const query = useInfiniteQuery({
        queryKey: ['xbox-achievements', token.uhs, xuid, title],
        queryFn: ({pageParam, signal}) => client.achievements_get_title.query({xuid, token, titleId: title, continuationToken: pageParam}, {signal}),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: nextPage,
        retry: false,
    })
    const items = loadedItems(query.data?.pages, item => item.id)
    const visible = items.filter(item => filter === 'all' || item.unlocked === (filter === 'unlocked'))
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
            {(['all', 'unlocked', 'locked'] as const).map(option => <button key={option} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)}>
                {option.charAt(0).toUpperCase() + option.slice(1)}
            </button>)}
        </div>}
        {query.isPending && <p role="status">Loading game achievements…</p>}
        {query.isError && <p className="v3-notice" role="alert">Couldn’t load this game’s achievements. Try again.</p>}
        {query.isSuccess && visible.length === 0 && <p className="v3-notice">No {filter === 'all' ? '' : filter + ' '}achievements on the loaded pages.</p>}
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
    const router = useRouter()
    const title = typeof router.query.title === 'string' && /^\d{1,10}$/.test(router.query.title) ? router.query.title : undefined
    const account = profile.data ? {...credentials, xuid: profile.data.xuid} : undefined

    return <DashboardLayout>
        <Head><title>Greenlight V3 — Achievements</title></Head>
        {account ? (title ? <GameAchievements key={title} account={account} title={title}/> : <Games account={account}/>) : <>
            <header className="v3-page-header"><h1>Achievements</h1>
                {signedIn && <Refresh pending={profile.isFetching} refresh={() => void profile.refetch()}/>}
            </header>
            {signedIn && profile.isPending && <p role="status">Loading your Xbox profile…</p>}
            {(!signedIn || profile.isError) && <p role="alert" className="v3-notice">Couldn’t load your Xbox profile. {signedIn ? 'Refresh to try again.' : 'Sign in again.'}</p>}
        </>}
    </DashboardLayout>
}
