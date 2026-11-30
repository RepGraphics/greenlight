export type LibraryCollections = {favorites: string[]; recent: string[]}

const favoriteLimit = 200
const recentLimit = 30
const validId = (id: unknown): id is string => typeof id === 'string' && id.trim().length > 0 && id.length <= 160

export const emptyLibraryCollections = (): LibraryCollections => ({favorites: [], recent: []})

export function normalizeLibraryCollections(value: unknown): LibraryCollections {
    if (typeof value !== 'object' || value === null) return emptyLibraryCollections()
    const favorites = 'favorites' in value && Array.isArray(value.favorites) ? value.favorites : []
    const recent = 'recent' in value && Array.isArray(value.recent) ? value.recent : []
    return {
        favorites: [...new Set(favorites.slice(-favoriteLimit).filter(validId))],
        recent: [...new Set(recent.slice(0, recentLimit).filter(validId))],
    }
}

export function toggleFavorite(collections: LibraryCollections, id: string): LibraryCollections {
    if (!validId(id)) return collections
    const favorites = collections.favorites.includes(id)
        ? collections.favorites.filter(item => item !== id)
        : [...collections.favorites, id].slice(-favoriteLimit)
    return {...collections, favorites}
}

export function openLibraryTitle(collections: LibraryCollections, id: string): LibraryCollections {
    if (!validId(id) || collections.recent[0] === id) return collections
    return {...collections, recent: [id, ...collections.recent.filter(item => item !== id)].slice(0, recentLimit)}
}
