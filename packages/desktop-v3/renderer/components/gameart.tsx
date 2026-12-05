import {Gamepad2} from 'lucide-react'
import {useEffect, useState} from 'react'
import ArtworkImage from './artworkimage'

export default function GameArt({sources, lazy = true, revision = 0}: {sources: (string | undefined)[]; lazy?: boolean; revision?: number}) {
    const candidates = [...new Set(sources.filter((url): url is string => Boolean(url)))]
    const [unavailable, setUnavailable] = useState<{sources: Set<string>; revision: number}>()
    const source = candidates.find(url => !unavailable?.sources.has(url))

    useEffect(() => {
        // Keep a working fallback mounted. Retry only when every candidate failed.
        if (!source && unavailable && unavailable.revision !== revision) setUnavailable(undefined)
    }, [source, unavailable, revision])

    return <span className="v3-game-art" aria-hidden="true">
        <Gamepad2 size={44} strokeWidth={1.25}/>
        {source && <ArtworkImage key={source} source={source} lazy={lazy} onUnavailable={() => {
            setUnavailable(previous => {
                const failed = new Set(candidates.filter(url => previous?.sources.has(url)))
                failed.add(source)
                return {sources: failed, revision}
            })
        }}/>}
    </span>
}
