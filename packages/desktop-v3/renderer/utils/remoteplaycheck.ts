import type {ConsoleSummary} from './consoles'
import type {CapabilityState} from './devicecapabilities'
import {defaultStreamOrigin} from './remotesession'

export type ConsoleLookup = {state: 'found'; console: ConsoleSummary} | {state: 'missing' | 'unavailable'}
type CheckStatus = 'available' | 'attention' | 'unknown'
export type RemotePlayCheckRow = {label: string; value: string; status: CheckStatus; detail?: string}

export function hasRemotePlayRegion(regions: unknown) {
    try {
        return Boolean(defaultStreamOrigin(regions))
    } catch {
        return false
    }
}

function toggleCheck(label: string, enabled: boolean | null): RemotePlayCheckRow {
    if (enabled === null) return {label, value: 'Unknown', status: 'unknown'}
    if (enabled) return {label, value: 'Enabled', status: 'available'}
    return {label, value: 'Disabled', status: 'attention'}
}

export function consolePowerCheck(state: string | undefined): RemotePlayCheckRow {
    switch (state?.trim().toLowerCase()) {
        case 'on': return {label: 'Console power', value: 'On', status: 'available'}
        case 'connectedstandby': return {label: 'Console power', value: 'Standby', status: 'available'}
        case 'off': return {label: 'Console power', value: 'Off', status: 'attention', detail: 'Turn on the Xbox before trying Remote Play.'}
        default: return {label: 'Console power', value: 'Unknown', status: 'unknown'}
    }
}

export function remotePlayChecks(lookup: ConsoleLookup, account: {authorized: boolean; region: boolean},
    device: {webrtc: boolean; h264: CapabilityState}): RemotePlayCheckRow[] {
    const console = lookup.state === 'found' ? lookup.console : undefined
    const lookupCheck: RemotePlayCheckRow = lookup.state === 'found'
        ? {label: 'Xbox console lookup', value: 'Found', status: 'available'}
        : lookup.state === 'missing'
            ? {label: 'Xbox console lookup', value: 'Missing', status: 'attention', detail: 'Check that this Xbox is linked to the signed-in account.'}
            : {label: 'Xbox console lookup', value: 'Unavailable', status: 'unknown', detail: 'Check your connection to Xbox and recheck.'}
    const authorization: RemotePlayCheckRow = account.authorized
        ? {label: 'Remote Play authorization', value: 'Available', status: 'available'}
        : {label: 'Remote Play authorization', value: 'Unavailable', status: 'attention', detail: 'Reopen your Xbox account to refresh streaming authorization.'}
    const region: RemotePlayCheckRow = !account.authorized
        ? {label: 'Streaming region', value: 'Unknown', status: 'unknown'}
        : account.region
            ? {label: 'Streaming region', value: 'Available', status: 'available'}
            : {label: 'Streaming region', value: 'Unavailable', status: 'attention', detail: 'Reopen your Xbox account to refresh the default streaming region.'}
    return [
        lookupCheck,
        consolePowerCheck(console?.powerState),
        toggleCheck('Remote management', console?.remoteManagementEnabled ?? null),
        toggleCheck('Console streaming', console?.consoleStreamingEnabled ?? null),
        authorization,
        region,
        {label: 'WebRTC', value: device.webrtc ? 'Available' : 'Unavailable', status: device.webrtc ? 'available' : 'attention',
            ...(device.webrtc ? {} : {detail: 'Use a browser or WebView with WebRTC support.'})},
        {label: 'H.264 receive support', value: device.h264 === 'available' ? 'Advertised' : device.h264 === 'unavailable' ? 'Unavailable' : 'Unknown',
            status: device.h264 === 'unavailable' ? 'attention' : device.h264},
    ]
}

export function remotePlayCheckReport(checks: RemotePlayCheckRow[]) {
    return ['StreamCloud V3 Remote Play check', 'Checks cover Xbox console discovery, account configuration and local playback APIs.', '',
        ...checks.map(({label, value}) => `${label.padEnd(26)}  ${value}`), ''].join('\n')
}
