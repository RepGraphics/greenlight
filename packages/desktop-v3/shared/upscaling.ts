export const standardVideoUpscaleModes = ['off', '1440p', '4k'] as const
export const fsrVideoUpscaleModes = ['fsr1-1440p', 'fsr1-4k'] as const
export const videoUpscaleModes = [...standardVideoUpscaleModes, ...fsrVideoUpscaleModes] as const
export type VideoUpscale = typeof videoUpscaleModes[number]
export const videoUpscaleLabels: Record<VideoUpscale, string> = {
    off: 'Off',
    '1440p': '1440p',
    '4k': '4K',
    'fsr1-1440p': 'AMD FSR 1 · 1440p',
    'fsr1-4k': 'AMD FSR 1 · 4K',
}

export function normalizeVideoUpscale(value: unknown): VideoUpscale {
    return videoUpscaleModes.find(mode => mode === value) ?? 'off'
}

export function isFsrUpscale(mode: VideoUpscale) {
    return mode === 'fsr1-1440p' || mode === 'fsr1-4k'
}

export function availableUpscaleMode(mode: VideoUpscale, desktop: boolean): VideoUpscale {
    return !desktop && isFsrUpscale(mode) ? (mode === 'fsr1-4k' ? '4k' : '1440p') : mode
}

export function upscaledSize(sourceWidth: number, sourceHeight: number, mode: VideoUpscale, maxWidth: number, maxHeight: number) {
    if (mode === 'off' || sourceWidth < 1 || sourceHeight < 1) return null
    const height = mode === '4k' || mode === 'fsr1-4k' ? 2160 : 1440
    const scale = Math.min(Math.min(maxWidth, height * 16 / 9) / sourceWidth, Math.min(maxHeight, height) / sourceHeight)
    if (!Number.isFinite(scale) || scale <= 1) return null
    return {width: Math.round(sourceWidth * scale), height: Math.round(sourceHeight * scale)}
}
