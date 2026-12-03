import {useEffect, useRef, useState} from 'react'
import {Download, Power, RefreshCw, X} from 'lucide-react'
import {consoleReady} from '../utils/consoles'
import {detectDeviceCapabilities, type DeviceCapabilities} from '../utils/devicecapabilities'
import {consolePowerCheck, remotePlayChecks, remotePlayCheckReport, type ConsoleLookup} from '../utils/remoteplaycheck'
import {saveWebFile} from '../utils/savefile'
import type {ConsoleWakeResult} from '../../shared/desktopcontracts'

const wakeCheckIntervalMs = 2_000
const wakeCheckWindowMs = 12_000

export default function ConsolePlayCheck({name, lookup, loading, account, onRefresh, onWake, onOpenSetup, onClose}: {
    name: string
    lookup: ConsoleLookup
    loading: boolean
    account: {authorized: boolean; region: boolean}
    onRefresh: () => void
    onWake?: (id: string) => Promise<ConsoleWakeResult>
    onOpenSetup?: () => void
    onClose: () => void
}) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [device, setDevice] = useState<DeviceCapabilities | null>(null)
    const [downloadFailed, setDownloadFailed] = useState(false)
    const [wake, setWake] = useState<ConsoleWakeResult | 'pending' | 'failed' | 'confirmed' | 'unconfirmed' | null>(null)

    useEffect(() => {
        const element = dialog.current
        element?.showModal()
        setDevice(detectDeviceCapabilities())
        return () => {if (element?.open) element.close()}
    }, [])

    const console = lookup.state === 'found' ? lookup.console : null
    const powerOn = consolePowerCheck(console?.powerState).value === 'On'
    const checkingPower = wake === 'sent' || wake === 'already-on'
    const checks = (!loading || checkingPower) && device ? remotePlayChecks(lookup, account, device) : null
    const canWake = Boolean(onWake && console?.remoteManagementEnabled === true && !powerOn)
    const openSetup = Boolean(onOpenSetup && checks && console && consoleReady(console) && account.authorized && account.region && device?.webrtc)
    const featuresDisabled = console?.remoteManagementEnabled === false || console?.consoleStreamingEnabled === false

    useEffect(() => {
        if (!checkingPower) return
        if (powerOn) {
            setWake('confirmed')
            return
        }
        const interval = setInterval(onRefresh, wakeCheckIntervalMs)
        const deadline = setTimeout(() => {
            clearInterval(interval)
            setWake('unconfirmed')
        }, wakeCheckWindowMs)
        return () => {clearInterval(interval);clearTimeout(deadline)}
    }, [checkingPower, onRefresh, powerOn])

    const requestWake = async () => {
        if (!onWake || !console || !canWake || loading || checkingPower || wake === 'pending') return
        setWake('pending')
        try {
            setWake(await onWake(console.id))
        } catch {
            setWake('failed')
        }
    }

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
                {onOpenSetup&&<p className="v3-muted">Start a session to test the network route and video playback.</p>}
            </>}
            <div className="v3-actions">
                {openSetup && <button type="button" className="v3-button v3-button-primary" disabled={loading || wake === 'pending'} onClick={onOpenSetup}>Open stream setup</button>}
                {canWake && <button type="button" className="v3-button v3-button-secondary" disabled={loading || checkingPower || wake === 'pending'}
                    onClick={() => void requestWake()}><Power size={16} aria-hidden="true"/> Wake Xbox</button>}
                <button type="button" className="v3-button v3-button-secondary" disabled={loading || wake === 'pending'} onClick={() => {
                    setDevice(detectDeviceCapabilities()); setDownloadFailed(false); onRefresh()
                }}><RefreshCw size={16} aria-hidden="true"/> Recheck</button>
                <button type="button" className="v3-button v3-button-secondary" disabled={!checks || loading} onClick={async () => {
                    if (!checks) return
                    try {
                        await saveWebFile(new Blob([remotePlayCheckReport(checks)], {type: 'text/plain'}), 'streamcloud-remote-play-check.txt')
                        setDownloadFailed(false)
                    } catch {setDownloadFailed(true)}
                }}><Download size={16} aria-hidden="true"/> Download report</button>
            </div>
            {wake === 'pending' && <p role="status">Asking Xbox to wake this console…</p>}
            {checkingPower && !powerOn && <p role="status">{wake === 'sent' ? 'Wake request sent. Checking console power…' : 'Xbox reported that this console is on. Checking its status…'}</p>}
            {(wake === 'confirmed' || wake === 'unconfirmed') && powerOn && <p role="status">This Xbox is on.</p>}
            {wake === 'unconfirmed' && !powerOn && <p role="status">Xbox hasn’t reported that the console is on yet. Select Recheck to update its status.</p>}
            {wake === 'unavailable' && <p role="alert">This Xbox is unavailable for remote management. Select Recheck to update its status.</p>}
            {wake === 'failed' && <p role="alert">Couldn’t confirm the wake request. Select Recheck to check console power before retrying.</p>}
            {downloadFailed && <p role="alert">Couldn’t download the Remote Play check.</p>}
        </div>
    </dialog>
}
