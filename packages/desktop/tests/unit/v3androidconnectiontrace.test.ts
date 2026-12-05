import {test} from 'node:test'
import assert from 'node:assert/strict'
import {androidConnectionRequestLimit, type AndroidConnectionRequest} from '../../renderer/lib/androidconnectiondiagnostics'
import {parseDiagnostics} from '../../renderer/lib/diagnosticsimport'
import {beginAndroidConnectionTrace, trackAndroidConnectionRequest} from '../../../desktop-v3/renderer/utils/androidconnectiontrace'
import {webDiagnosticReport} from '../../../desktop-v3/renderer/utils/webdiagnostics'

const host = 'https://uks.core.gssv-play-prod.xboxlive.com'
const session = host + '/v5/sessions/home/private-session'

test('Android request trace keeps useful timings through repeated Xbox status polling', () => {
    let now = 1000
    const trace = beginAndroidConnectionTrace(now)
    try {
        const play = trackAndroidConnectionRequest(host + '/v5/sessions/home/play', 'POST', () => now)
        now += 125
        play?.({status: 202})
        for (let index = 0; index < 40; index++) {
            trackAndroidConnectionRequest(session + '/state', 'GET', () => now)?.({status: 200})
            now += 1000
        }
        trackAndroidConnectionRequest('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', 'POST', () => now)?.({status: 400})
        trackAndroidConnectionRequest(session + '/ice?private-query', 'GET', () => now)?.({status: 200})
        trackAndroidConnectionRequest(session + '/ice', 'GET', () => now)?.({failure: 'tls'})
        assert.deepEqual(trace.read(), [
            {step: 'play', elapsedSeconds: 0, durationMs: 125, status: 202},
            {step: 'state', elapsedSeconds: .13, durationMs: 0, status: 200},
            {step: 'ice-read', elapsedSeconds: 40.13, durationMs: 0, failure: 'tls'},
        ])
    } finally {
        trace.close()
    }
})

test('late requests stay out of a new attempt and trace entries are capped', () => {
    const first = beginAndroidConnectionTrace(0)
    const late = trackAndroidConnectionRequest(session + '/state', 'GET', () => 0)
    const second = beginAndroidConnectionTrace(1)
    try {
        first.close()
        late?.({failure: 'timeout'})
        assert.deepEqual(first.read(), [])
        assert.deepEqual(second.read(), [])
        for (let index = 0; index < 40; index++) {
            trackAndroidConnectionRequest(session + '/state', 'GET', () => index * 1000 + 1)?.({status: 503})
        }
        assert.equal(second.read().length, androidConnectionRequestLimit)
        assert.equal(second.read()[0].elapsedSeconds, 40 - androidConnectionRequestLimit)
    } finally {
        second.close()
    }
})

test('export and import preserve typed Android outcomes without copying raw request information', () => {
    const event = {step: 'connect', elapsedSeconds: 4, durationMs: 82, status: 403} as const
    const input = [
        {...event, token: 'private-token', url: session},
        {...event, status: 900},
        {...event, failure: 'network'},
        {...event, status: undefined, failure: 'private-error'},
    ] as AndroidConnectionRequest[]
    const report = webDiagnosticReport([], 'home', 'Error', 'console-authorization', [
        {state: 'Failed', reason: 'start-unconfirmed', samples: [], androidRequests: input},
    ], undefined, undefined, input)
    const text = JSON.stringify(report)
    assert.equal(text.includes('private-'), false)
    assert.deepEqual(report.androidRequests, [event])
    assert.deepEqual(parseDiagnostics(text).attempts.map(attempt => attempt.androidRequests), [[event], [event]])
    assert.deepEqual(parseDiagnostics(JSON.stringify({...report, androidRequests: input})).attempts.at(-1)?.androidRequests, [event])
})
