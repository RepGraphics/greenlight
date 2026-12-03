import Head from 'next/head'
import type {ReactNode} from 'react'
import Brand from './brand'

export default function AuthLayout({children, compact = false}: {children: ReactNode; compact?: boolean}) {
    return <>
        <Head><title>StreamCloud V3 — Sign in</title></Head>
        <main className={compact ? 'auth-screen auth-screen-compact' : 'auth-screen'}>
            <div className="auth-layout">
                <header className="auth-intro">
                    <Brand/>
                    <h1>Stream Xbox games</h1>
                    <p>Play from your console or open your Cloud Gaming library.</p>
                </header>
                <section className="auth-panel" aria-labelledby="auth-heading">
                    {children}
                </section>
            </div>
        </main>
    </>
}
