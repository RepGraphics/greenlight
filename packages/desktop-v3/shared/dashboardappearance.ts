export const consoleIcons = ['console', 'controller', 'screen', 'portable'] as const
export type ConsoleIcon = typeof consoleIcons[number]
export type ConsoleAppearance = {account: string; id: string; name?: string; icon: ConsoleIcon; image?: string}
export type ProfileAppearance = {account: string; image: string}

const validAccount = (value: unknown): value is string => typeof value === 'string' && /^\d{1,20}$/.test(value)
const validImage = (value: unknown): value is string => typeof value === 'string' && value.length <= 180000 && /^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(value)

export function normalizeConsoleAppearances(value: unknown): ConsoleAppearance[] {
    const entries: ConsoleAppearance[] = []
    if (!Array.isArray(value)) return entries
    for (const row of value.slice(0, 18)) {
        if (!row || !validAccount(row.account) || typeof row.id !== 'string' || !row.id.trim() || row.id.length > 128) continue
        if (entries.some(entry => entry.account === row.account && entry.id === row.id)) continue
        const name = typeof row.name === 'string' ? row.name.trim().slice(0, 64) || undefined : undefined
        const icon = consoleIcons.find(choice => choice === row.icon) ?? 'console'
        const image = validImage(row.image) && row.image.length <= 76000 ? row.image : undefined
        if (name || image || icon !== 'console') entries.push({account: row.account, id: row.id, name, icon, image})
    }
    return entries
}

export function normalizeProfileAppearances(value: unknown): ProfileAppearance[] {
    const entries: ProfileAppearance[] = []
    if (!Array.isArray(value)) return entries
    for (const row of value.slice(0, 6)) {
        if (!row || !validAccount(row.account) || !validImage(row.image)) continue
        if (!entries.some(entry => entry.account === row.account)) entries.push({account: row.account, image: row.image})
    }
    return entries
}
