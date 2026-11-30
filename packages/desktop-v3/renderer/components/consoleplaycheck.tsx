import {useEffect, useRef, useState} from 'react'
import {Download, RefreshCw, X} from 'lucide-react'
import {consoleReady} from '../utils/consoles'
import {detectDeviceCapabilities, type DeviceCapabilities} from '../utils/devicecapabilities'
import {remotePlayChecks, remotePlayCheckReport, type ConsoleLookup} from '../utils/remoteplaycheck'
import {downloadWebCapture} from '../utils/webcapture'

export default function ConsolePlayCheck({name, lookup, loading, account, onRefresh, onOpenSetup, onClose}: {
    name: string
    lookup: ConsoleLookup
    loading: boolean
    account: {authorized: boolean; region: boolean}
    onRefresh: () => void
    onOpenSetup: () => void
    onClose: () => void
}) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [device, setDevice] = useState<DeviceCapabilities | null>(null)
    const [downloadFailed, setDownloadFailed] = useState(false)

    useEffect(() => {
        const element = dialog.current
        element?.showModal()
        setDevice(detectDeviceCapabilities())
        return () => {if (element?.open) element.close()}
    }, [])

    const checks = !loading && device ? remotePlayChecks(lookup, account, device) : null
    const console = lookup.state === 'found' ? lookup.console : null
    const openSetup = Boolean(checks && console && consoleReady(console) && account.authorized && account.region && device?.webrtc)
    const featuresDisabled = console?.remoteManagementEnabled === false || console?.consoleStreamingEnabled === false

    return <dialog className="v3-game-dialog v3-console-check" ref={dialog} aria-labelledby="v3-console-check-title"
        onClose={() => {if (!dialog.current?.open) onClose()}}>
        <div className="v3-game-dialog-body">
            <header className="v3-console-check-header">
                <div><h2 id="v3-console-check-title">Remote Play check</h2><p className="v3-muted">{name}</p></div>
                <button type="button" className="v3-button v3-button-secondary v3-icon-button" aria-label="Close Remote Play check" onClick={() => dialog.current?.close()}><X size={19} aria-hidden="true"/></button>
            </header>
            {!checks ? <p role="status">Checking console status and playback support…</p> : <>
                <dl className="v3-console-check-grid">
                    {checks.map(({label, value, status, detail}) => <div key={label} data-status={status}>
                        <dt>{label}</dt><dd>{value}</dd>
                        {detail && <dd className="v3-muted">{detail}</dd>}
                    </div>)}
                </dl>
                {featuresDisabled && <p>Enable remote features in your Xbox settings, then recheck.</p>}
                <p className="v3-muted">Start a session to test the network route and video playback.</p>
            </>}
            <div className="v3-actions">
                {openSetup && <button type="button" className="v3-button v3-button-primary" onClick={onOpenSetup}>Open stream setup</button>}
                <button type="button" className="v3-button v3-button-secondary" disabled={loading} onClick={() => {
                    setDevice(detectDeviceCapabilities()); setDownloadFailed(false); onRefresh()
                }}><RefreshCw size={16} aria-hidden="true"/> Recheck</button>
                <button type="button" className="v3-button v3-button-secondary" disabled={!checks} onClick={() => {
                    if (!checks) return
                    try {
                        downloadWebCapture(new Blob([remotePlayCheckReport(checks)], {type: 'text/plain'}), 'streamcloud-remote-play-check.txt')
                        setDownloadFailed(false)
                    } catch {setDownloadFailed(true)}
                }}><Download size={16} aria-hidden="true"/> Download report</button>
            </div>
            {downloadFailed && <p role="alert">Couldn’t download the Remote Play check.</p>}
        </div>
    </dialog>
}
