import {useEffect, useRef, useState} from 'react'

export default function ArtworkImage({source, lazy = false, onUnavailable}: {
    source: string; lazy?: boolean; onUnavailable?: () => void
}) {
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
            } catch {
                // The renderer can still request the original image.
            }
            if (!cancelled) setUrl(objectUrl ?? source)
        }
        let observer: IntersectionObserver | undefined
        if (lazy && anchor.current && typeof IntersectionObserver !== 'undefined') {
            observer = new IntersectionObserver(entries => {
                if (!entries.some(entry => entry.isIntersecting)) return
                observer?.disconnect()
                void load()
            }, {rootMargin: '240px'})
            observer.observe(anchor.current)
        } else void load()

        return () => {
            cancelled = true
            observer?.disconnect()
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
    }, [source, lazy])

    return <span ref={anchor} className="v3-artwork-image">
        {url && <img key={url} src={url} alt="" loading={lazy ? 'lazy' : 'eager'} referrerPolicy="no-referrer" onError={event => {
            if (url !== source) {
                URL.revokeObjectURL(url)
                setUrl(source)
            } else {
                event.currentTarget.hidden = true
                onUnavailable?.()
            }
        }}/>}
    </span>
}
