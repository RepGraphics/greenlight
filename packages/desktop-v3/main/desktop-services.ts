import {app, dialog, ipcMain, safeStorage, type BrowserWindow, type IpcMainInvokeEvent} from 'electron'
import {randomUUID} from 'node:crypto'
import {realpath} from 'node:fs/promises'
import {isAbsolute, join} from 'node:path'
import Store from 'electron-store'
import {appRouter, createCallerFactory, SmartglassController, XboxAuthController} from '@greenlight/platform'
import {DesktopAccounts, type StoredXboxAccount} from './accounts'
import {ArtworkCache} from './artworkcache'
import {normalizeStreamPreferences, type StreamPreferences} from '../shared/streampreferences'
import type {ConsoleWakeResult} from '../shared/desktopcontracts'
import {exportCaptureFile, validateCaptureExport} from '../../desktop/main/helpers/captureexport'
import {captureLimitBytes, captureLimitCount} from '../../desktop/renderer/lib/capturelibrary'

export type TrustedFrame = (event: IpcMainInvokeEvent) => boolean

export function setupDesktopServices(trusted: TrustedFrame, owner: BrowserWindow) {
    const artwork = new ArtworkCache(join(app.getPath('userData'), 'ArtworkCache'))
    const settings = new Store<{preferences: StreamPreferences}>({name: 'v3-preferences'})
    const accounts = new Store<{accounts: StoredXboxAccount[]}>({name: 'v3-accounts'})
    const xboxAuth = new XboxAuthController()
    const smartglass = new SmartglassController()
    const waking = new Set<string>()
    let captureExport: {id: string; directory: string; filesLeft: number; bytesLeft: number} | undefined
    let exportBusy = false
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
            if (!trusted(event)) throw Error('Untrusted StreamCloud window.')
            try {
                return await operation(value)
            } catch {
                throw Error('StreamCloud could not complete this operation.')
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
    const windowVisible = () => owner.isVisible() && !owner.isMinimized()
    handle('desktop:window:visible', windowVisible)
    const publishVisibility = () => {
        if (!owner.webContents.isDestroyed()) owner.webContents.send('desktop:window:visibility', windowVisible())
    }
    owner.on('minimize', publishVisibility)
    owner.on('restore', publishVisibility)
    owner.on('hide', publishVisibility)
    owner.on('show', publishVisibility)
    handle('desktop:capture-export:choose', async count => {
        if (exportBusy || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > captureLimitCount) {
            throw Error('Capture export unavailable.')
        }
        exportBusy = true
        captureExport = undefined
        try {
            const result = await dialog.showOpenDialog(owner, {
                title: 'Export selected captures',
                properties: ['openDirectory', 'createDirectory'],
                defaultPath: app.getPath('videos'),
            })
            if (result.canceled) return null
            const path = result.filePaths[0]
            if (!path || !isAbsolute(path)) throw Error('Invalid capture folder.')
            const directory = await realpath(path)
            captureExport = {id: randomUUID(), directory, filesLeft: count, bytesLeft: captureLimitBytes}
            return captureExport.id
        } finally {
            exportBusy = false
        }
    })
    handle('desktop:capture-export:write', async value => {
        const job = captureExport
        if (exportBusy || !job || !job.filesLeft || !value || typeof value !== 'object'
            || !('id' in value) || value.id !== job.id || !('capture' in value)) throw Error('Capture export unavailable.')
        const capture = validateCaptureExport(value.capture)
        if (capture.bytes.byteLength > job.bytesLeft) throw Error('Capture export size exceeded.')
        job.filesLeft--
        job.bytesLeft -= capture.bytes.byteLength
        exportBusy = true
        try {
            return await exportCaptureFile(job.directory, capture)
        } finally {
            exportBusy = false
        }
    })
    handle('desktop:capture-export:close', id => {
        if (captureExport && captureExport.id === id) captureExport = undefined
    })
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
