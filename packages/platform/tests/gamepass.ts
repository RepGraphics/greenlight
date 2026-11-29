import assert from 'node:assert/strict'
import GamePassController from '../src/controller/gamepass.js'

describe('Cloud Gaming catalog metadata', () => {
    it('looks up public artwork when Xbox omits the market', async () => {
        const catalog = new GamePassController(async (input, init) => {
            const request = new Request(input, init)
            const url = new URL(request.url)
            assert.equal(url.origin, 'https://catalog.gamepass.com')
            assert.equal(url.pathname, '/v3/products')
            assert.equal(url.searchParams.get('market'), 'GB')
            assert.equal(url.searchParams.get('language'), 'en-gb')
            assert.equal(request.headers.has('authorization'), false)
            assert.deepEqual(await request.json(), {Products: ['9NNX1VVR3KNQ']})
            return Response.json({Products: {}})
        })
        await catalog.resolveTitles({token: 'fixture-token', market: '', language: 'en-GB'}, ['9NNX1VVR3KNQ'])
    })

    it('keeps a valid Xbox market and handles a missing language', async () => {
        const catalog = new GamePassController(async input => {
            const url = new URL(String(input))
            assert.equal(url.searchParams.get('market'), 'CA')
            assert.equal(url.searchParams.get('language'), 'en-us')
            return Response.json({Products: {}})
        })
        await catalog.resolveTitles({token: 'fixture-token', market: ' ca ', language: ''}, ['9NNX1VVR3KNQ'])
        await assert.rejects(catalog.resolveTitles({token: '', market: 'GB', language: 'en-gb'}, ['9NNX1VVR3KNQ']), {code: 'UNAUTHORIZED'})
    })
})
