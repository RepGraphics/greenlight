import Link from 'next/link'
import {Cloud, Gamepad2, Settings2, Trophy, UserRound, Users} from 'lucide-react'
import {useRouter} from 'next/router'
import {useAuth} from '../contexts/AuthContext'
import Brand from './brand'
import AccountAction from './accountaction'
import {AccountAvatar} from './accountpicker'

const pages = [
    {path: '/home', label: 'Cloud Gaming', short: 'Cloud', Icon: Cloud},
    {path: '/consoles', label: 'My Consoles', short: 'Consoles', Icon: Gamepad2},
    {path: '/friends', label: 'Friends', Icon: Users},
    {path: '/profile', label: 'Profile', Icon: UserRound},
    {path: '/achievements', label: 'Achievements', Icon: Trophy, desktopOnly: true},
    {path: '/settings', label: 'Settings', Icon: Settings2},
]

export default function Sidebar() {
    const router = useRouter()
    const {pathname} = router
    const {authState, desktop, activeAccount, accountSaved} = useAuth()
    const profile = authState?.webToken?.data.DisplayClaims?.xui?.[0]
    const name = profile && typeof profile === 'object' && 'gtg' in profile ? profile.gtg : undefined
    const accountName = activeAccount?.name || (typeof name === 'string' && name.trim() ? name.trim() : 'Xbox account')
    return <aside className="v3-sidebar">
        <Brand showVersion={false}/>
        <nav aria-label="Greenlight">
            {pages.map(({path, label, short, Icon, desktopOnly}) => <Link key={path} href={path + '/'}
                className={desktopOnly ? 'v3-desktop-nav-link' : undefined} aria-label={label}
                aria-current={pathname === path ? 'page' : undefined}
                data-mobile-current={path === '/profile' && pathname === '/achievements' ? 'true' : undefined}>
                <Icon size={19} aria-hidden="true"/>
                {short ? <><span className="v3-nav-full-label">{label}</span><span className="v3-nav-short-label">{short}</span></> : <span>{label}</span>}
            </Link>)}
        </nav>
        <div className="v3-sidebar-account">
            <AccountAvatar account={activeAccount} name={accountName}/>
            <div className="v3-account-label"><p title={accountName}>{accountName}</p>
                {desktop && !accountSaved && <small>Session only</small>}
            </div>
            <AccountAction compact/>
        </div>
    </aside>
}
