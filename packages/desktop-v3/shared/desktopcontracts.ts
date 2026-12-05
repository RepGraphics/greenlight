import type {StreamPreferences} from './streampreferences'
import type {LibraryCollections} from './librarycollections'
import type {RouterOutputs} from '../renderer/utils/trpc'
import type {CaptureKind} from '../../desktop/renderer/lib/capturelibrary'

export interface XboxAccount {
    id: string
    name: string
    avatar?: string
}

export interface DesktopSession {
    account: XboxAccount | null
    saved: boolean
    libraryCollections: LibraryCollections
    webToken: RouterOutputs['auth_get_webtoken']
    streamingTokens: RouterOutputs['auth_get_streamingtokens'] | null
}

export interface DeviceCodePrompt {
    user_code: string
    verification_uri: string
    expires_in?: number
}

export interface CachedArtwork {
    mime: string
    data: ArrayBuffer
}

export type ConsoleWakeResult = 'sent' | 'already-on' | 'unavailable'

export interface DesktopBridge {
    artwork: {
        load: (source: string) => Promise<CachedArtwork | null>
    }
    preferences: {
        load: () => Promise<StreamPreferences | null>
        save: (value: StreamPreferences) => Promise<void>
    }
    windowVisibility: {
        isVisible: () => Promise<boolean>
        subscribe: (onChange: (visible: boolean) => void) => () => void
    }
    captureExport: {
        choose: (count: number) => Promise<string | null>
        write: (id: string, capture: {name: string; kind: CaptureKind; bytes: Uint8Array}) => Promise<string>
        close: (id: string) => Promise<void>
    }
    consoles: {
        wake: (id: string) => Promise<ConsoleWakeResult>
    }
    accounts: {
        list: () => Promise<{available: boolean; accounts: XboxAccount[]; recentAccountId: string | null}>
        start: () => Promise<DeviceCodePrompt>
        finish: () => Promise<DesktopSession>
        open: (id: string) => Promise<DesktopSession>
        saveLibraryCollections: (id: string, collections: LibraryCollections) => Promise<void>
        remove: (id: string) => Promise<void>
        cancel: () => Promise<void>
    }
}
