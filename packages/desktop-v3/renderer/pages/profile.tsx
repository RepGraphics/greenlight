import Head from 'next/head'
import Link from 'next/link'
import {ChevronRight, RefreshCw, Trophy, UserRound, Users} from 'lucide-react'
import AccountAction from '../components/accountaction'
import DashboardLayout from '../components/dashboardlayout'
import useXboxProfile from '../contexts/useXboxProfile'

export default function ProfilePage() {
    const {profile, signedIn} = useXboxProfile()
    const account = profile.data
    return <DashboardLayout>
        <Head><title>Greenlight V3 — Profile</title></Head>
        <header className="v3-page-header">
            <h1>Profile</h1>
            <button className="v3-button v3-button-secondary" disabled={!signedIn || profile.isFetching} type="button" onClick={() => void profile.refetch()}>
                <RefreshCw size={16} aria-hidden="true"/> Refresh
            </button>
        </header>
        {signedIn && profile.isPending && <p role="status">Loading your Xbox profile…</p>}
        {(!signedIn || profile.isError) && <p className="v3-notice" role="alert">
            Couldn’t load your Xbox profile. {signedIn ? 'Refresh to try again.' : 'Sign in again.'}
        </p>}
        {account && <section className="v3-profile-banner" aria-label="Your Xbox profile">
            <div className="v3-profile-identity">
                <div className="v3-avatar" aria-hidden="true">
                    <UserRound size={30}/>
                    {account.avatar && <img src={account.avatar} key={account.avatar} alt="" referrerPolicy="no-referrer" onError={event => {event.currentTarget.hidden = true}}/>}
                </div>
                <h2>{account.name}</h2>
            </div>
            {account.gamerscore !== undefined && <div className="v3-profile-score">
                <Trophy size={17} aria-hidden="true"/>
                <strong>{account.gamerscore.toLocaleString()}</strong>
                <span>Gamerscore</span>
            </div>}
        </section>}
        <nav className="v3-profile-links" aria-label="Xbox profile">
            <Link className="v3-panel" href="/achievements/"><Trophy aria-hidden="true"/><span>Achievements</span><ChevronRight aria-hidden="true"/></Link>
            <Link className="v3-panel" href="/friends/"><Users aria-hidden="true"/><span>Friends</span><ChevronRight aria-hidden="true"/></Link>
        </nav>
        <AccountAction/>
    </DashboardLayout>
}
