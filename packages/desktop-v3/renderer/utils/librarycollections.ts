import type {CloudTitle} from './cloudlibrary'
import type {LibraryCollections} from '../../shared/librarycollections'

export type LibraryView='all'|'favorites'|'recent'
// Collections contain identifiers only. Always intersect with the current
// catalog and its search/entitlement filters before rendering or launching.
export function libraryView(titles:CloudTitle[],collections:LibraryCollections,view:LibraryView):CloudTitle[]{
    if(view==='favorites'){
        const ids=new Set(collections.favorites)
        return titles.filter(title=>ids.has(title.id))
    }
    if(view==='recent'){
        const byId=new Map(titles.map(title=>[title.id,title]))
        return collections.recent.flatMap(id=>{const title=byId.get(id);return title?[title]:[]})
    }
    return titles
}
