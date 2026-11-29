import {Gamepad2} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'

function Artwork({source, lazy}: {source: string; lazy: boolean}) {
    const anchor = useRef<HTMLSpanElement>(null)
    const [url, setUrl] = useState<string>()

    useEffect(() => {
        const cache = window.greenlightDesktop?.artwork
        if (!cache) {
            setUrl(source)
            return
        }

        let cancelled = false
        let objectUrl: string | undefined
        const load = async () => {
            try {
                const entry = await cache.load(source)
                if (cancelled) return
                if (entry) objectUrl = URL.createObjectURL(new Blob([entry.data], {type: entry.mime}))
            } finally {
                if (!cancelled) setUrl(objectUrl ?? source)
            }
        }
        const start = () => {void load().catch(() => {})}
        let observer: IntersectionObserver | undefined
        if (lazy && anchor.current && typeof IntersectionObserver !== 'undefined') {
            observer = new IntersectionObserver(entries => {
                if (!entries.some(entry => entry.isIntersecting)) return
                observer?.disconnect()
                start()
            }, {rootMargin: '240px'})
            observer.observe(anchor.current)
        } else start()

        return () => {
            cancelled = true
            observer?.disconnect()
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
    }, [source, lazy])

    return <span ref={anchor} className="v3-game-art-image">
        {url && <img key={url} src={url} alt="" loading={lazy ? 'lazy' : 'eager'} referrerPolicy="no-referrer" onError={event => {
            if (url !== source) setUrl(source)
            else event.currentTarget.hidden = true
        }}/>}
    </span>
}

export default function GameArt({src, lazy = true}: {src?: string; lazy?: boolean}) {
    return <span className="v3-game-art" aria-hidden="true">
        <Gamepad2 size={44} strokeWidth={1.25}/>
        {src && <Artwork key={src} source={src} lazy={lazy}/>}
    </span>
}
