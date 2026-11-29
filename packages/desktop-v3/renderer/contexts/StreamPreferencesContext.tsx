import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from 'react'
import {defaultStreamPreferences, normalizeStreamPreferences, preferencesKey, type StreamPreferences} from '../../shared/streampreferences'

type PreferenceUpdate = StreamPreferences | ((previous: StreamPreferences) => StreamPreferences)
const Preferences = createContext<{
    preferences: StreamPreferences
    savePreferences: (value: PreferenceUpdate) => Promise<boolean>
    ready: boolean
    storageAvailable: boolean
} | null>(null)

export function StreamPreferencesProvider({children}: {children: ReactNode}) {
    const [preferences, setPreferences] = useState(defaultStreamPreferences)
    const [storageAvailable, setStorageAvailable] = useState(true)
    const [ready,setReady] = useState(false)
    const version = useRef(0)
    const currentPreferences = useRef(defaultStreamPreferences)

    function apply(value: StreamPreferences) {
        currentPreferences.current = value
        setPreferences(value)
    }

    useEffect(() => {
        let current = true
        const initialVersion = version.current
        async function load() {
            const desktop = window.greenlightDesktop?.preferences
            try {
                const native = desktop ? await desktop.load() : null
                if (!current || initialVersion !== version.current) return
                if (native) {apply(normalizeStreamPreferences(native));return}
                const legacy = localStorage.getItem(preferencesKey)
                if (legacy) {
                    const migrated = normalizeStreamPreferences(JSON.parse(legacy))
                    apply(migrated)
                    if (desktop) await desktop.save(migrated)
                }
            } catch {
                if (current && initialVersion === version.current) setStorageAvailable(false)
            } finally {
                if (current) setReady(true)
            }
        }
        void load()
        return () => {current = false}
    }, [])

    async function savePreferences(value: PreferenceUpdate) {
        const next = normalizeStreamPreferences(typeof value === 'function' ? value(currentPreferences.current) : value)
        const revision = ++version.current
        apply(next)
        const desktop = window.greenlightDesktop?.preferences
        try {
            if (desktop) await desktop.save(next)
            else localStorage.setItem(preferencesKey, JSON.stringify(next))
            if (version.current === revision) setStorageAvailable(true)
            return true
        } catch {
            if (version.current === revision) setStorageAvailable(false)
            return false
        }
    }

    return <Preferences.Provider value={{preferences, savePreferences, storageAvailable, ready}}>{children}</Preferences.Provider>
}

export function useStreamPreferences() {
    const context = useContext(Preferences)
    if (!context) throw Error('Missing streaming preferences provider')
    return context
}
