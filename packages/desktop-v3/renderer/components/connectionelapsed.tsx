import {useEffect, useState} from 'react'

export default function ConnectionElapsed({startedAt}: {startedAt: number}) {
    const [seconds, setSeconds] = useState(0)
    useEffect(() => {
        const update = () => setSeconds(Math.max(0, Math.floor((performance.now() - startedAt) / 1000)))
        update()
        const timer = setInterval(update, 1000)
        return () => clearInterval(timer)
    }, [startedAt])
    const minutes = Math.floor(seconds / 60)
    return <span className="v3-connection-elapsed">Elapsed {minutes}:{String(seconds % 60).padStart(2, '0')}</span>
}
