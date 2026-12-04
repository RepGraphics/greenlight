export const startupPages = {
    cloud: {href: '/home/', label: 'Cloud Gaming'},
    consoles: {href: '/consoles/', label: 'My Consoles'},
    friends: {href: '/friends/', label: 'Friends'},
    profile: {href: '/profile/', label: 'Profile'},
    activity: {href: '/activity/', label: 'Activity'},
} as const

export type StartupPage = keyof typeof startupPages

export function normalizeStartupPage(value: unknown): StartupPage {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(startupPages, value)
        ? value as StartupPage : 'cloud'
}
