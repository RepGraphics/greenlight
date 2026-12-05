import {test} from 'node:test'
import assert from 'node:assert/strict'
import {hasRemotePlayRegion, remotePlayChecks, remotePlayCheckReport, waitForConsoleWake} from '../../../desktop-v3/renderer/utils/remoteplaycheck'

const account = {authorized: true, region: true}
const device = {webrtc: true, h264: 'available'} as const
const xbox = {id: 'private-id', name: 'private-console', powerState: 'ConnectedStandby', remoteManagementEnabled: true, consoleStreamingEnabled: false}
const values = (checks: ReturnType<typeof remotePlayChecks>) => Object.fromEntries(checks.map(row => [row.label, row.value]))

test('Remote Play check distinguishes standby, disabled flags and missing service data', () => {
    const checks = remotePlayChecks({state: 'found', console: xbox}, account, device)
    assert.equal(values(checks)['Xbox console lookup'], 'Found')
    assert.equal(values(checks)['Console power'], 'Standby')
    assert.equal(values(checks)['Remote management'], 'Enabled')
    assert.equal(values(checks)['Console streaming'], 'Disabled')
    const partial = remotePlayChecks({state: 'found', console: {...xbox, powerState: 'Off', consoleStreamingEnabled: null}}, account, device)
    assert.equal(values(partial)['Console power'], 'Off')
    assert.equal(values(partial)['Console streaming'], 'Unknown')
    assert.equal(values(remotePlayChecks({state: 'missing'}, account, device))['Xbox console lookup'], 'Missing')
    const unavailable = values(remotePlayChecks({state: 'unavailable'}, account, device))
    assert.equal(unavailable['Xbox console lookup'], 'Unavailable')
    assert.equal(unavailable['Remote management'], 'Unknown')
})

test('Remote Play check uses a valid default region and reports local capabilities separately', () => {
    const valid = {isDefault: true, baseUri: 'https://uks.core.gssv-play-prodxhome.xboxlive.com/'}
    assert.equal(hasRemotePlayRegion([valid]), true)
    assert.equal(hasRemotePlayRegion([{...valid, baseUri: 'https://invalid.example/'}]), false)
    assert.equal(hasRemotePlayRegion([valid, valid]), false)
    const results = values(remotePlayChecks({state: 'found', console: xbox}, {authorized: true, region: false}, {webrtc: false, h264: 'unknown'}))
    assert.equal(results['Remote Play authorization'], 'Available')
    assert.equal(results['Streaming region'], 'Unavailable')
    assert.equal(results['WebRTC'], 'Unavailable')
    assert.equal(results['H.264 receive support'], 'Unknown')
    const signedOut = values(remotePlayChecks({state: 'missing'}, {authorized: false, region: false}, device))
    assert.equal(signedOut['Remote Play authorization'], 'Unavailable')
    assert.equal(signedOut['Streaming region'], 'Unknown')
})

test('Remote Play check exports fixed labels and omits console identifiers and raw state strings', () => {
    const result = remotePlayChecks({state: 'found', console: {...xbox, powerState: 'private-power-state'}}, account, device)
    const report = remotePlayCheckReport(result)
    assert.equal(report.includes('private-'), false)
    assert.match(report, /Xbox console lookup\s+Found/)
    assert.match(report, /Console power\s+Unknown/)
})

test('Remote Play wakes a standby console once and waits until Xbox reports it on', async () => {
    const actions: string[] = []
    const states = ['ConnectedStandby', 'On']
    await waitForConsoleWake(xbox, async () => {
        actions.push('wake')
        return 'sent'
    }, async () => {
        const powerState = states.shift()!
        actions.push(powerState)
        return {...xbox, powerState}
    }, new AbortController().signal, () => actions.push('waking'), {pollMs: 0, timeoutMs: 1000})
    assert.deepEqual(actions, ['waking', 'wake', 'ConnectedStandby', 'On'])
})

test('Remote Play skips waking a powered-on console and cancels before waiting if the user exits', async () => {
    const uncalled = () => assert.fail('Unexpected wake or power request')
    await waitForConsoleWake({...xbox, powerState: 'On'}, uncalled, uncalled, new AbortController().signal, uncalled)

    const controller = new AbortController()
    const reason = new Error('left Remote Play')
    await assert.rejects(waitForConsoleWake(xbox, async () => {
        controller.abort(reason)
        return 'sent'
    }, uncalled, controller.signal, () => {}), error => error === reason)
})

test('a successful wake can proceed when the console list remains stale', async () => {
    await waitForConsoleWake(xbox, async () => 'sent', async () => xbox,
        new AbortController().signal, () => {}, {pollMs: 1, timeoutMs: 10})
})
