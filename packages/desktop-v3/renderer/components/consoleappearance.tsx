import {useEffect, useRef, useState} from 'react'
import {Gamepad2, Monitor, PcCase, Smartphone, X} from 'lucide-react'
import {consoleIcons, type ConsoleAppearance, type ConsoleIcon} from '../../shared/dashboardappearance'
import {imageFileTypes, readLocalArtwork} from '../utils/localart'

const icons = {console: PcCase, controller: Gamepad2, screen: Monitor, portable: Smartphone}
const labels = {console: 'Console', controller: 'Controller', screen: 'TV', portable: 'Handheld'}

export function ConsoleArt({icon = 'console', image}: {icon?: ConsoleIcon; image?: string}) {
    const Icon = icons[icon]
    return <div className="v3-console-art" aria-hidden="true">
        <Icon size={60} strokeWidth={1.25}/>
        {image && <img src={image} key={image} alt="" onError={event => {event.currentTarget.hidden = true}}/>}
    </div>
}

export default function EditConsoleAppearance({originalName, value, onSave, onClose}: {
    originalName: string
    value: ConsoleAppearance
    onSave: (value: ConsoleAppearance) => Promise<boolean>
    onClose: () => void
}) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [name, setName] = useState(value.name ?? '')
    const [icon, setIcon] = useState(value.icon)
    const [image, setImage] = useState(value.image)
    const [pending, setPending] = useState(false)
    const [message, setMessage] = useState('')
    useEffect(() => {
        const element = dialog.current
        element?.showModal()
        return () => {if (element?.open) element.close()}
    }, [])

    async function choose(file: File) {
        setPending(true)
        setMessage('')
        try { setImage(await readLocalArtwork(file, 560, 360, 76000)) }
        catch (error) { setMessage(error instanceof Error ? error.message : 'Couldn’t open the image.') }
        finally { setPending(false) }
    }

    return <dialog className="v3-game-dialog" ref={dialog} aria-labelledby="v3-console-edit-title"
        onCancel={event => {if (pending) event.preventDefault()}} onClose={() => {if (!dialog.current?.open) onClose()}}>
        <div className="v3-game-dialog-visual v3-console-preview">
            <ConsoleArt icon={icon} image={image}/>
            <button type="button" className="v3-button v3-button-secondary v3-icon-button" disabled={pending} aria-label="Close console appearance" onClick={() => dialog.current?.close()}><X size={19}/></button>
        </div>
        <form className="v3-game-dialog-body" onSubmit={async event => {
            event.preventDefault()
            if (pending) return
            const submitted = { ...value, name: name.trim() === originalName ? undefined : name, icon, image }
            setPending(true)
            setMessage('')
            if (await onSave(submitted)) dialog.current?.close()
            else {setPending(false);setMessage('Couldn’t save this console’s appearance. Try again.')}
        }}>
            <h2 id="v3-console-edit-title">Personalize console</h2>
            <label className="v3-setting">Display name <input className="v3-field" maxLength={64} placeholder={originalName} value={name} onChange={event => setName(event.target.value)}/></label>
            <label className="v3-setting">Console icon <select className="v3-field" value={icon} onChange={event => setIcon(event.target.value as ConsoleIcon)}>
                {consoleIcons.map(choice => <option key={choice} value={choice}>{labels[choice]}</option>)}
            </select></label>
            <label className="v3-setting">Custom image <input className="v3-input-file" type="file" accept={imageFileTypes} disabled={pending} onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void choose(file)
            }}/></label>
            {image && <div className="v3-actions">
                <button className="v3-button v3-button-secondary" type="button" disabled={pending} onClick={() => setImage(undefined)}>Use console icon</button>
            </div>}
            {message && <p className="v3-notice" role="status">{message}</p>}
            <div className="v3-actions">
                <button className="v3-button v3-button-primary" type="submit" disabled={pending}>Save appearance</button>
                <button className="v3-button v3-button-secondary" type="button" disabled={pending} onClick={() => {setName('');setIcon('console');setImage(undefined)}}>Reset appearance</button>
            </div>
            <p className="v3-muted">Appearance is saved on this device for this Xbox account.</p>
        </form>
    </dialog>
}
