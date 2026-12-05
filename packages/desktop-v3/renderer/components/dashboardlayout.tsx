import {useCallback, useRef, type ReactNode} from 'react'
import {useRouter} from 'next/router'
import DashboardInput from '../../../desktop/renderer/components/ui/dashboardinput'
import useAndroidBack from '../hooks/useandroidback'
import Sidebar, {profileDetailPages} from './sidebar'

export default function DashboardLayout({children, onAndroidBack}: {children: ReactNode; onAndroidBack?: () => boolean}) {
    const scope = useRef<HTMLDivElement>(null)
    const router = useRouter()
    const goHome = useCallback(() => {
        if (router.pathname !== '/home') void router.push('/home/')
    }, [router])
    useAndroidBack(() => {
        if (onAndroidBack?.()) return true
        if (router.pathname === '/home') return false
        void router.replace(profileDetailPages.includes(router.pathname) ? '/profile/' : '/home/')
        return true
    })

    return <div className={process.env.NEXT_PUBLIC_BUILD_TARGET === 'android' ? 'v3-dashboard v3-dashboard-android' : 'v3-dashboard'} ref={scope}>
        <DashboardInput enabled scope={scope} keyboardNavigation={false} onBack={goHome}/>
        <Sidebar/>
        <main id="dashboard-content" className="v3-dashboard-content">
            <div className="v3-dashboard-inner">{children}</div>
        </main>
    </div>
}
