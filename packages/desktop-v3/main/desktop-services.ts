import {app, ipcMain, safeStorage, type IpcMainInvokeEvent} from 'electron'
import {join} from 'node:path'
import Store from 'electron-store'
import {appRouter, createCallerFactory, SmartglassController, XboxAuthController} from '@greenlight/platform'
import {DesktopAccounts, type StoredXboxAccount} from './accounts'
import {ArtworkCache} from './artworkcache'
import {normalizeStreamPreferences, type StreamPreferences} from '../shared/streampreferences'
import type {ConsoleWakeResult} from '../shared/desktopcontracts'

export type TrustedFrame = (event: IpcMainInvokeEvent) => boolean

export function setupDesktopServices(trusted: TrustedFrame) {
    const artwork = new ArtworkCache(join(app.getPath('userData'), 'ArtworkCache'))
    const settings = new Store<{preferences: StreamPreferences}>({name: 'v3-preferences'})
    const accounts = new Store<{accounts: StoredXboxAccount[]}>({name: 'v3-accounts'})
    const xboxAuth = new XboxAuthController()
    const smartglass = new SmartglassController()
    const waking = new Set<string>()
    const xbox = createCallerFactory(appRouter)({})
    const manager = new DesktopAccounts<Awaited<ReturnType<XboxAuthController['refreshSavedAccount']>>>({
        start: () => xboxAuth.startMsalAuth(),
        verify: code => xboxAuth.verifyDeviceCode(code),
        refresh: token => xboxAuth.refreshSavedAccount(token),
        session: token => xboxAuth.getDesktopSession(token),
        profile: async credentials => {
            const response = await xbox.profile_get_current(credentials)
            const person = response.data?.profileUsers?.[0]
            if (typeof person?.id !== 'string' || !/^\d{1,20}$/.test(person.id)) return null
            const value = (id: string) => person.settings?.find(setting => setting.id === id)?.value
            return {id: person.id, name: value('Gamertag') ?? value('GameDisplayName') ?? 'Xbox account', avatar: value('GameDisplayPicRaw')}
        },
        // Windows is the supported persistent-account target for this preview.
        canSave: () => process.platform === 'win32' ? safeStorage.isAsyncEncryptionAvailable() : Promise.resolve(false),
        encrypt: async value => (await safeStorage.encryptStringAsync(value)).toString('base64'),
        decrypt: async value => (await safeStorage.decryptStringAsync(Buffer.from(value, 'base64'))).result,
        read: () => {
            const entries = accounts.get('accounts', [])
            if (!Array.isArray(entries)) return []
            return entries.filter(entry => entry && typeof entry.id === 'string' && typeof entry.name === 'string'
                && typeof entry.encryptedRefreshToken === 'string' && entry.encryptedRefreshToken.length <= 32768)
        },
        write: value => accounts.set('accounts', value),
    })

    const handle = (channel: string, operation: (value: unknown) => unknown) => {
        ipcMain.handle(channel, async (event, value: unknown) => {
            if (!trusted(event)) throw Error('Untrusted Greenlight window.')
            try {
                return await operation(value)
            } catch {
                throw Error('Greenlight could not complete this operation.')
            }
        })
    }
    const id = (value: unknown) => {
        if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw Error('Invalid account.')
        return value
    }

    handle('desktop:artwork:load', source => artwork.load(source))
    handle('desktop:preferences:load', () => settings.has('preferences') ? normalizeStreamPreferences(settings.get('preferences')) : null)
    handle('desktop:preferences:save', value => settings.set('preferences', normalizeStreamPreferences(value)))
    handle('desktop:consoles:wake', async (id): Promise<ConsoleWakeResult> => {
        if (typeof id !== 'string' || !id.trim() || id.length > 128 || waking.has(id)) {
            throw Error('Xbox wake request is unavailable.')
        }
        const {credentials, isCurrent} = manager.consoleAuthorization()
        waking.add(id)
        try {
            const {data} = await smartglass.getConsolesList(credentials)
            if (!isCurrent()) throw Error('The Xbox account changed.')
            if (!Array.isArray(data?.result)) throw Error('Xbox console list is unavailable.')
            const target = data.result.find(console => console?.id === id)
            if (target?.remoteManagementEnabled !== true) return 'unavailable'
            if (typeof target.powerState === 'string' && target.powerState.trim().toLowerCase() === 'on') return 'already-on'
            await smartglass.wakeConsole(credentials, id)
            return 'sent'
        } finally {
            waking.delete(id)
        }
    })
    handle('desktop:accounts:list', () => manager.list())
    handle('desktop:accounts:start', () => manager.start())
    handle('desktop:accounts:finish', () => manager.finish())
    handle('desktop:accounts:open', value => manager.open(id(value)))
    handle('desktop:accounts:save-library', value => {
        if (!value || typeof value !== 'object' || !('id' in value) || !('collections' in value)) throw Error('Invalid Xbox library.')
        manager.saveLibraryCollections(id(value.id), value.collections)
    })
    handle('desktop:accounts:remove', value => manager.remove(id(value)))
    handle('desktop:accounts:cancel', () => manager.cancel())
    return manager
}
