import Link from 'next/link'
import {Activity, Cloud, Gamepad2, Images, Settings2, UserRound, Users} from 'lucide-react'
import {useRouter} from 'next/router'
import {useAuth} from '../contexts/AuthContext'
import Brand from './brand'
import {AccountAvatar} from './accountpicker'
import AccountAction from './accountaction'

const pages = [
    {path: '/home', label: 'Cloud Gaming', Icon: Cloud},
    {path: '/consoles', label: 'My Consoles', Icon: Gamepad2},
    {path: '/friends', label: 'Friends', Icon: Users},
    {path: '/captures', label: 'Captures', Icon: Images},
    {path: '/activity', label: 'Activity', Icon: Activity},
    {path: '/settings', label: 'Settings', Icon: Settings2},
]
const androidPages = [
    {path: '/home', label: 'Cloud', Icon: Cloud},
    {path: '/consoles', label: 'Consoles', Icon: Gamepad2},
    {path: '/friends', label: 'Friends', Icon: Users},
    {path: '/profile', label: 'Profile', Icon: UserRound},
    {path: '/settings', label: 'Settings', Icon: Settings2},
]
const android = process.env.NEXT_PUBLIC_BUILD_TARGET === 'android'
export const profileDetailPages = ['/achievements', '/captures', '/activity']

export default function Sidebar() {
    const router = useRouter()
    const {pathname} = router
    const {authState, desktop, activeAccount, accountSaved} = useAuth()
    const profile = authState?.webToken?.data.DisplayClaims?.xui?.[0]
    const name = profile && typeof profile === 'object' && 'gtg' in profile ? profile.gtg : undefined
    const accountName = activeAccount?.name || (typeof name === 'string' && name.trim() ? name.trim() : 'Xbox account')

    if (android) return <nav className="v3-android-navigation" aria-label="StreamCloud">
        {androidPages.map(({path, label, Icon}) => <Link key={path} href={path + '/'}
            aria-current={pathname === path ? 'page' : path === '/profile' && profileDetailPages.includes(pathname) ? 'location' : undefined}>
            <span className="v3-android-navigation-icon"><Icon size={21} aria-hidden="true"/></span>
            <span>{label}</span>
        </Link>)}
    </nav>

    return <aside className="v3-sidebar">
        <Brand showVersion={false}/>
        <nav aria-label="StreamCloud">
            {pages.map(({path, label, Icon}) => <Link key={path} href={path + '/'} aria-current={pathname === path ? 'page' : undefined}>
                <Icon size={19} aria-hidden="true"/>{label}
            </Link>)}
        </nav>
        <div className="v3-sidebar-account">
            <Link className="v3-sidebar-profile" href="/profile/" aria-label="Xbox profile" aria-current={pathname === '/profile' ? 'page' : undefined}>
                <AccountAvatar account={activeAccount} name={accountName}/>
                <div className="v3-account-label"><p title={accountName}>{accountName}</p><small>{desktop && !accountSaved ? 'Session only' : 'View profile'}</small></div>
            </Link>
            <AccountAction compact/>
        </div>
    </aside>
}
