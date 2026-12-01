import {useEffect, useState} from 'react'
import Link from 'next/link'
import {useRouter} from 'next/router'
import AuthLayout from '../components/authlayout'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'

export default function StartupPage() {
    const router = useRouter()
    const {preferences, ready} = useStreamPreferences()
    const [failed, setFailed] = useState(false)
    const path = preferences.startPage === 'consoles' ? '/consoles/' : '/home/'
    const name = preferences.startPage === 'consoles' ? 'My Consoles' : 'Cloud Gaming'

    useEffect(() => {
        if (!ready || !router.isReady) return
        let current = true
        const showFailure = () => {if (current) setFailed(true)}
        void router.replace(path).then(opened => {if (!opened) showFailure()}, showFailure)
        return () => {current = false}
    }, [ready, router, path])

    return <AuthLayout>
        <h2 id="auth-heading">Opening StreamCloud</h2>
        {failed ? <>
            <p role="alert">Couldn’t open {name} automatically.</p>
            <Link href={path} className="v3-button v3-button-primary">Open {name}</Link>
        </> : <p className="auth-status" role="status"><span className="auth-spinner" aria-hidden="true"/>
            {ready ? `Opening ${name}…` : 'Loading preferences…'}</p>}
    </AuthLayout>
}
