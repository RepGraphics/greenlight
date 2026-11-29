const storeImageHosts = new Set([
    'store-images.s-microsoft.com',
    'store-images.microsoft.com',
])

const imageHosts = new Set([
    ...storeImageHosts,
    'images-eds-ssl.xboxlive.com',
    'images-eds.xboxlive.com',
    'avatar-ssl.xboxlive.com',
])

export function xboxImage(value: unknown) {
    if (typeof value !== 'string' || value.length > 2048) return undefined
    try {
        const url = new URL(value.startsWith('//') ? 'https:' + value : value)
        if (url.protocol === 'https:' && imageHosts.has(url.hostname) && !url.port && !url.username && !url.password) {
            return url.href
        }
    } catch {
        return undefined
    }
    return undefined
}

export function xboxStoreArtwork(value: unknown, width: number) {
    // TitleHub still sends HTTP links for Store artwork. Use the same CDN over HTTPS.
    const source = typeof value === 'string' && /^http:\/\/store-images\.(?:s-)?microsoft\.com\/image\//i.test(value)
        ? 'https:' + value.slice(5)
        : value
    const safe = xboxImage(source)
    if (!safe) return undefined
    const url = new URL(safe)
    if (storeImageHosts.has(url.hostname) && url.pathname.startsWith('/image/') && !url.search) {
        url.searchParams.set('w', String(width))
    }
    return url.href
}
