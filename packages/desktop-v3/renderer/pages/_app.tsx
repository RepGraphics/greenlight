import type { AppProps } from 'next/app'
import { TrpcProviderComponent } from '../providers/trpc'
import { AuthProvider } from '../contexts/AuthContext'
import { StreamPreferencesProvider, useStreamPreferences } from '../contexts/StreamPreferencesContext'
import Head from 'next/head'
import type {ReactNode} from 'react'
import SignInGate from '../components/signingate'


import '../styles/globals.css'
import '../styles/v3-shell.css'

function Appearance({children}: {children: ReactNode}) {
  const {preferences} = useStreamPreferences()
  return <div className="v3-appearance" data-theme={preferences.theme} data-accent={preferences.accent}>
    <Head><link rel="icon" type="image/svg+xml" href="/images/streamcloud.svg"/></Head>
    {children}
  </div>
}

function StreamCloudDesktop({ Component, pageProps }: AppProps) {

  return (
    <TrpcProviderComponent>
      <AuthProvider>
        <StreamPreferencesProvider>
          <Appearance><SignInGate>
              <Component {...pageProps} />
          </SignInGate></Appearance>
        </StreamPreferencesProvider>
      </AuthProvider>
    </TrpcProviderComponent>
  );
}

export default StreamCloudDesktop
