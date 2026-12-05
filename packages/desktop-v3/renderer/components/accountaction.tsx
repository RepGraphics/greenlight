import {ArrowLeftRight, LogOut} from 'lucide-react'
import {useRouter} from 'next/router'
import {useAuth} from '../contexts/AuthContext'

export default function AccountAction({compact = false}: {compact?: boolean}) {
    const router = useRouter()
    const {desktop, logout, savedAccounts} = useAuth()
    const canSwitch = desktop && savedAccounts.length > 0
    const label = canSwitch ? 'Switch account' : 'Sign out'

    function signOut() {
        if (canSwitch || window.confirm('Sign out of StreamCloud?')) {
            logout()
            if ((desktop || process.env.NEXT_PUBLIC_BUILD_TARGET === 'android') && router.pathname !== '/app') void router.replace('/app/')
        }
    }

    return <button className={'v3-button ' + (compact ? 'v3-sign-out' : 'v3-button-secondary')} aria-label={label} title={label} type="button" onClick={signOut}>
        {canSwitch ? <ArrowLeftRight size={17} aria-hidden="true"/> : <LogOut size={17} aria-hidden="true"/>}
        {!compact && label}
    </button>
}
