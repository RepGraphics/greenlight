import {useEffect, useState, type ReactNode} from 'react'
import {useAuth} from '../contexts/AuthContext'
import AuthHome from '../pages/auth/home'
import AuthLoading from '../pages/auth/loading'
import AccountPicker from './accountpicker'

export default function SignInGate({children}: {children: ReactNode}) {
    const {isAuthenticated, isAuthenticating, desktop, savedAccounts} = useAuth()
    const [adding, setAdding] = useState(false)
    useEffect(() => {if (isAuthenticated) setAdding(false)}, [isAuthenticated])
    if (isAuthenticated) return <>{children}</>
    if (isAuthenticating) return <AuthLoading/>
    const hasAccounts = desktop && savedAccounts.length > 0
    if (hasAccounts && !adding) return <AccountPicker onAdd={() => setAdding(true)}/>
    return <AuthHome onBack={hasAccounts ? () => setAdding(false) : undefined}/>
}
