import {useState} from 'react'
import Head from 'next/head'
import {Activity, RefreshCw, Search, Star, UserRound, Users} from 'lucide-react'
import ArtworkImage from '../components/artworkimage'
import DashboardLayout from '../components/dashboardlayout'
import XboxPresence from '../components/xboxpresence'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'
import useXboxProfile from '../contexts/useXboxProfile'
import useXboxFriends, {type XboxFriend} from '../contexts/useXboxFriends'
import useXboxPresence from '../contexts/useXboxPresence'

function Avatar({name, image, lazy}: Pick<XboxFriend, 'name' | 'image'> & {lazy?: boolean}) {
    return <span className="v3-avatar" aria-hidden="true">
        {Array.from(name)[0] ?? <UserRound size={20}/>}
        {image && <ArtworkImage source={image} key={image} lazy={lazy}/>}
    </span>
}

export default function FriendsPage() {
    const {signedIn, profile, credentials: {uhs}} = useXboxProfile()
    const account = profile.data
    const [search, setSearch] = useState('')
    const [expandedActivity, setExpandedActivity] = useState<{account: string; friend: string}>()
    const {preferences, savePreferences, ready, storageAvailable} = useStreamPreferences()
    const {friendsFilter: filter, friendsSort: sort} = preferences
    const friends = useXboxFriends()
    const searchTerm = search.trim().toLocaleLowerCase()
    const visible = (friends.data ?? []).filter(person => {
        if (filter === 'favorites' && !person.favorite) return false
        if (filter === 'online' && !person.online || filter === 'offline' && person.online) return false
        return [person.name, person.status ?? ''].some(value => value.toLocaleLowerCase().includes(searchTerm))
    }).sort((a,b) => {
        if (sort === 'online' && a.online !== b.online) return Number(b.online)-Number(a.online)
        if (sort === 'favorites' && a.favorite !== b.favorite) return Number(b.favorite)-Number(a.favorite)
        return (sort === 'reverse' ? -1 : 1) * a.name.localeCompare(b.name)
    })
    const showPresence = process.env.NEXT_PUBLIC_BUILD_TARGET === 'electron'
    const expandedFriend = expandedActivity?.account === uhs
        ? visible.find(person => person.id === expandedActivity.friend) : undefined
    const presence = useXboxPresence(Boolean(expandedFriend), expandedFriend?.id)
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
            <select className="v3-field" aria-label="Filter friends" value={filter} disabled={!ready} onChange={event => {
                const friendsFilter = event.target.value as typeof filter
                void savePreferences(previous => ({...previous, friendsFilter}))
            }}>
                <option value="all">All friends</option><option value="online">Online</option><option value="offline">Offline</option><option value="favorites">Favourites</option>
            </select>
            <select className="v3-field" aria-label="Sort friends" value={sort} disabled={!ready} onChange={event => {
                const friendsSort = event.target.value as typeof sort
                void savePreferences(previous => ({...previous, friendsSort}))
            }}>
                <option value="online">Online first</option><option value="favorites">Favourites first</option><option value="name">Name A–Z</option><option value="reverse">Name Z–A</option>
            </select>
            {(search || filter !== 'all') && <button type="button" className="v3-button v3-button-secondary" onClick={()=>{
                setSearch('')
                if (filter !== 'all') void savePreferences(previous => ({...previous, friendsFilter: 'all'}))
            }}>Clear filters</button>}
        </div>
        {!storageAvailable && <p className="v3-notice" role="status">Device storage is unavailable. Friends preferences apply until this window closes.</p>}
        {signedIn && friends.isPending && <p role="status">Loading Xbox friends…</p>}
        {(!signedIn || friends.isError) && <p className="v3-notice v3-section-spacing" role="alert">Couldn’t load Xbox friends. {signedIn ? 'Refresh to try again.' : 'Sign in again.'}</p>}
        {friends.isSuccess && <p className="v3-browse-count" role="status">{visible.length} of {friends.data.length} friends</p>}
        {friends.isSuccess && visible.length === 0 && <section className="v3-panel v3-empty v3-section-spacing"><Users size={30} aria-hidden="true"/><h2>{searchTerm || filter!=='all' ? 'No matching friends' : 'No friends to show'}</h2></section>}
        {visible.length > 0 && <ul className="v3-panel v3-people v3-section-spacing" aria-label="Xbox friends">
            {visible.map(person => <li key={person.id}>
                <Avatar name={person.name} image={person.image} lazy/>
                <div><strong>{person.name}{person.favorite&&<Star size={13} aria-label="Favourite" className="v3-friend-star"/>}</strong><p>{person.status || (person.online ? 'Online' : 'Offline')}</p></div>
                <div className="v3-friend-actions">
                    {person.online && <span className="v3-console-ready">Online</span>}
                    {showPresence && <button type="button" className="v3-button v3-button-secondary v3-friend-activity-button"
                        aria-label={'Xbox activity for ' + person.name} aria-expanded={expandedFriend?.id === person.id}
                        onClick={() => setExpandedActivity(expandedFriend?.id === person.id ? undefined : {account: uhs, friend: person.id})}>
                        <Activity size={15} aria-hidden="true"/> Activity
                    </button>}
                </div>
                {expandedFriend?.id === person.id && <div className="v3-friend-activity" role="region" aria-label={person.name + ' on Xbox'}>
                    {presence.isPending && <p role="status">Loading Xbox activity…</p>}
                    {presence.isError && <p role="status">Xbox activity is unavailable.</p>}
                    {presence.data && <XboxPresence presence={presence.data}/>}
                </div>}
            </li>)}
        </ul>}
    </DashboardLayout>
}
