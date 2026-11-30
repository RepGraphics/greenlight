import {Gamepad2} from 'lucide-react'
import {useState} from 'react'
import ArtworkImage from './artworkimage'

export default function GameArt({src, fallback, lazy = true, revision = 0}: {src?: string; fallback?: string; lazy?: boolean; revision?: number}) {
    const [unavailable, setUnavailable] = useState<{source: string; revision: number}>()
    const retrySource = unavailable?.source !== src || unavailable?.revision !== revision
    const source = src && retrySource ? src : fallback === src ? undefined : fallback
    return <span className="v3-game-art" aria-hidden="true">
        <Gamepad2 size={44} strokeWidth={1.25}/>
        {source && <ArtworkImage key={source} source={source} lazy={lazy} onUnavailable={() => {
            if (source === src) setUnavailable({source, revision})
        }}/>}
    </span>
}
