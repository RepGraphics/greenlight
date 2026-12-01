import {useRef, useState} from 'react'
import {Cloud, Gamepad2} from 'lucide-react'
import {sessionBitrateLabel} from '../../../desktop/renderer/lib/sessionquality'
import {updateTargetSetup, type SavedTargetSetup} from '../../shared/websetup'
import {useStreamPreferences} from '../contexts/StreamPreferencesContext'

const groups = [
    {type: 'home', title: 'Remote Play', fallback: 'Xbox console', Icon: Gamepad2},
    {type: 'cloud', title: 'Cloud Gaming', fallback: 'Cloud game', Icon: Cloud},
] as const

export default function SavedStreamSetups() {
    const {preferences, ready, savePreferences} = useStreamPreferences()
    const heading = useRef<HTMLHeadingElement>(null)
    const [status, setStatus] = useState<{name: string; saved: boolean} | null>(null)
    const [pending, setPending] = useState(false)

    async function clearSetup(entry: SavedTargetSetup, name: string) {
        if (pending || !window.confirm(`Clear the saved setup for ${name}?`)) return
        heading.current?.focus({preventScroll: true})
        setPending(true)
        const saved = await savePreferences(previous => ({
            ...previous,
            targetSetups: updateTargetSetup(previous.targetSetups, entry.type, entry.id, null),
        }))
        setStatus({name, saved})
        setPending(false)
    }

    return <section aria-labelledby="saved-stream-setups" className="v3-preference-section">
        <h2 ref={heading} tabIndex={-1} id="saved-stream-setups">Saved stream setups</h2>
        <p className="v3-muted">A saved setup takes priority when you open stream setup for that game or console on this device.</p>
        {status && <p className="v3-notice v3-section-spacing" role={status.saved ? 'status' : 'alert'}>
            {status.saved ? `Saved setup cleared for ${status.name}.` : `The setup for ${status.name} is cleared for this window. StreamCloud couldn’t save the change to this device.`}
        </p>}
        {!ready ? <p className="v3-section-spacing" role="status">Loading saved setups…</p>
            : preferences.targetSetups.length === 0 ? <div className="v3-panel v3-empty v3-section-spacing">
                <h3>No saved setups</h3>
                <p>Open stream setup for a game or console and save your choices to see them here.</p>
            </div> : groups.map(({type, title, fallback, Icon}) => {
                const entries = preferences.targetSetups.filter(entry => entry.type === type)
                if (!entries.length) return null
                return <section key={type} className="v3-saved-setup-group v3-section-spacing" aria-labelledby={'saved-setup-'+type}>
                    <h3 id={'saved-setup-'+type}><Icon size={17} aria-hidden="true"/>{title}</h3>
                    <ul className="v3-preference-rows">
                        {entries.map(entry => {
                            const {setup} = entry
                            const name = entry.name ?? `${fallback} · …${entry.id.slice(-8)}`
                            return <li key={entry.id} className="v3-preference-row v3-saved-setup-row">
                                <div>
                                    <span><bdi>{name}</bdi></span>
                                    <p>{setup.resolution}p · {sessionBitrateLabel(setup.bitrate, 'Automatic bitrate')}
                                        {setup.consolePaired ? ' · Controller connected to Xbox' : setup.keyboard ? ' · Keyboard & mouse controller' : ''}</p>
                                </div>
                                <div className="v3-preference-control">
                                    <button type="button" className="v3-button v3-button-secondary" disabled={pending}
                                        aria-label={'Clear saved setup for '+name} onClick={() => void clearSetup(entry, name)}>Clear setup</button>
                                </div>
                            </li>
                        })}
                    </ul>
                </section>
            })}
    </section>
}
