import assert from 'node:assert/strict'
import PresenceController from '../src/controller/presence.js'
import {createOnDeviceRouter} from '../src/ondevice.js'

const token = {uhs: '42', token: 'fixture-token'}

describe('Xbox presence', () => {
    it('requests detailed activity for self and a selected Xbox user', async () => {
        const paths: string[] = []
        const caller = createOnDeviceRouter(async (input, init) => {
            const request = new Request(input, init)
            const url = new URL(request.url)
            assert.equal(url.origin, 'https://userpresence.xboxlive.com')
            assert.equal(url.search, '?level=all')
            assert.equal(request.headers.get('authorization'), 'XBL3.0 x=42;fixture-token')
            assert.equal(request.headers.get('x-xbl-contract-version'), '3')
            assert.equal(request.redirect, 'error')
            assert.equal(request.method, 'GET')
            paths.push(url.pathname)
            return Response.json({state: 'Online', devices: [
                {titles: [{name: 'Older game', state: 'active', timestamp: '2026-10-20T17:00:00Z'}]},
                {titles: [
                    {name: 'Current game', state: 'Active', placement: 'Full', lastModified: '2026-10-20T18:00:00Z',
                        activity: {richPresence: 'Playing co-op', privateData: 'omitted'}},
                    {name: 'Background app', state: 'active', placement: 'background', timestamp: '2026-10-20T19:00:00Z'},
                    {name: 'Inactive game', state: 'inactive', timestamp: '2026-10-20T20:00:00Z'},
                ]},
            ]})
        }).createCaller({})
        const result = {state: 'online', title: 'Current game', activity: 'Playing co-op'}
        assert.deepEqual(await caller.profile_get_presence({token}), result)
        assert.deepEqual(await caller.profile_get_presence({token, xuid: '1234567890123456'}), result)
        await assert.rejects(caller.profile_get_presence({token, xuid: '../me'}), {code: 'BAD_REQUEST'})
        assert.deepEqual(paths, ['/users/me', '/users/xuid(1234567890123456)'])
    })

    it('honours Xbox status when activity details are limited or missing', async () => {
        const devices = [{titles: [{name: 'Stale title', state: 'active'}]}]
        for (const state of ['offline', 'away']) {
            const service = new PresenceController(async () => Response.json({state, devices}))
            assert.deepEqual(await service.get(token), {state})
        }
        const service = new PresenceController(async () => Response.json({state: 'online'}))
        assert.deepEqual(await service.get(token), {state: 'online'})
    })

    it('redacts upstream errors and honours cancellation', async () => {
        let requests = 0
        const service = new PresenceController(async () => {
            requests++
            throw Error('private fixture error')
        })
        const abort = new AbortController()
        abort.abort()
        await assert.rejects(service.get(token, undefined, abort.signal), {name: 'AbortError'})
        assert.equal(requests, 0)
        await assert.rejects(service.get(token), {message: 'Xbox activity is unavailable'})
    })
})
