export const imageFileTypes = 'image/png,image/jpeg,image/webp'

export async function readLocalArtwork(file: File, width: number, height: number, maxLength = 160000) {
    if (!imageFileTypes.split(',').includes(file.type) || file.size > 12 * 1024 * 1024) {
        throw Error('Choose a PNG, JPEG or WebP image under 12 MB.')
    }
    return resizeLocalArtwork(file, width, height, maxLength)
}

export async function resizeLocalArtwork(blob: Blob, width: number, height: number, maxLength: number) {
    const image = await createImageBitmap(blob)
    try {
        const canvas = document.createElement('canvas')
        const scale = Math.min(width / image.width, height / image.height, 1)
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw Error('Image editing is unavailable.')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        for (const quality of [.82, .64, .44, .24]) {
            const data = canvas.toDataURL('image/webp', quality)
            if (data.startsWith('data:image/webp;base64,') && data.length <= maxLength) return data
        }
        throw Error('This image could not be resized. Choose a smaller image.')
    } finally {
        image.close()
    }
}
