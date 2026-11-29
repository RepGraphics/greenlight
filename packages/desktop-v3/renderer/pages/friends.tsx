import {useState} from 'react'
import Head from 'next/head'
import {RefreshCw, Search, Star, UserRound, Users} from 'lucide-react'
import DashboardLayout from '../components/dashboardlayout'
import useXboxProfile from '../contexts/useXboxProfile'
import useXboxFriends, {type XboxFriend} from '../contexts/useXboxFriends'

type Filter = 'all' | 'online' | 'offline' | 'favorites'
type Sort = 'online' | 'name' | 'reverse'

function Avatar({name, image}: Pick<XboxFriend, 'name' | 'image'>) {
    return <span className="v3-avatar" aria-hidden="true">
        {name[0] ?? <UserRound size={20}/>}
        {image && <img src={image} key={image} alt="" referrerPolicy="no-referrer" onError={event => {event.currentTarget.hidden = true}}/>}
    </span>
}

export default function FriendsPage() {
    const {signedIn, profile} = useXboxProfile()
    const account = profile.data
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState<Filter>('all')
    const [sort, setSort] = useState<Sort>('online')
    const friends = useXboxFriends()
    const searchTerm = search.trim().toLocaleLowerCase()
    const visible = (friends.data ?? []).filter(person => {
        if (filter === 'favorites' && !person.favorite) return false
        if (filter === 'online' && !person.online || filter === 'offline' && person.online) return false
        return [person.name, person.status ?? ''].some(value => value.toLocaleLowerCase().includes(searchTerm))
    }).sort((a,b) => {
        if (sort === 'online' && a.online !== b.online) return Number(b.online)-Number(a.online)
        return (sort === 'reverse' ? -1 : 1) * a.name.localeCompare(b.name)
    })
    return <DashboardLayout>
        <Head><title>StreamCloud V3 — Friends</title></Head>
        <header className="v3-page-header">
            <div><h1>Friends</h1><p>See who’s online on Xbox.</p></div>
            <button className="v3-button v3-button-secondary" type="button" disabled={friends.isFetching || !signedIn} onClick={() => {void friends.refetch();void profile.refetch()}}><RefreshCw size={16} aria-hidden="true"/> Refresh</button>
        </header>
        {account && <section className="v3-panel v3-profile v3-section-spacing" aria-label="Your Xbox profile">
            <Avatar name={account.name} image={account.avatar}/><div><h2>{account.name}</h2>{account.gamerscore!==undefined&&<p>{account.gamerscore.toLocaleString()} Gamerscore</p>}</div>
        </section>}
        <div className="v3-filters v3-section-spacing v3-browse-filters">
            <label className="v3-search"><Search size={17} aria-hidden="true"/><input className="v3-field" type="search" maxLength={100} placeholder="Search friends" aria-label="Search friends" value={search} onChange={event=>setSearch(event.target.value)}/></label>
            <select className="v3-field" aria-label="Filter friends" value={filter} onChange={event=>setFilter(event.target.value as Filter)}>
                <option value="all">All friends</option><option value="online">Online</option><option value="offline">Offline</option><option value="favorites">Favourites</option>
            </select>
            <select className="v3-field" aria-label="Sort friends" value={sort} onChange={event=>setSort(event.target.value as Sort)}>
                <option value="online">Online first</option><option value="name">Name A–Z</option><option value="reverse">Name Z–A</option>
            </select>
        </div>
        {signedIn && friends.isPending && <p role="status">Loading Xbox friends…</p>}
        {(!signedIn || friends.isError) && <p className="v3-notice v3-section-spacing" role="alert">Couldn’t load Xbox friends. {signedIn ? 'Refresh to try again.' : 'Sign in again.'}</p>}
        {friends.isSuccess && <p className="v3-browse-count" role="status">{visible.length} of {friends.data.length} friends</p>}
        {friends.isSuccess && visible.length === 0 && <section className="v3-panel v3-empty v3-section-spacing"><Users size={30} aria-hidden="true"/><h2>{searchTerm || filter!=='all' ? 'No matching friends' : 'No friends to show'}</h2></section>}
        {visible.length > 0 && <ul className="v3-panel v3-people v3-section-spacing" aria-label="Xbox friends">
            {visible.map(person => <li key={person.id}>
                <Avatar {...person}/>
                <div><strong>{person.name}{person.favorite&&<Star size={13} aria-label="Favourite" className="v3-friend-star"/>}</strong><p>{person.status || (person.online ? 'Online' : 'Offline')}</p></div>
                {person.online && <span className="v3-console-ready">Online</span>}
            </li>)}
        </ul>}
    </DashboardLayout>
}
