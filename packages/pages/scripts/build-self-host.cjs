const {build} = require('esbuild')
const {copyFileSync} = require('node:fs')
const {resolve} = require('node:path')
const {copyWebExport} = require('./copy-web.cjs')

async function main() {
    const output = resolve(__dirname, '../dist/self-host')
    copyWebExport(resolve(__dirname, '../public'), resolve(output, 'public'))
    await build({
        entryPoints: [resolve(__dirname, 'self-host.ts')],
        outfile: resolve(output, 'server.cjs'),
        bundle: true,
        platform: 'node',
        target: 'node24',
        logLevel: 'info',
    })
    copyFileSync(resolve(__dirname, '../SELF-HOSTING.md'), resolve(output, 'README.md'))
    copyFileSync(resolve(__dirname, '../../../LICENSE'), resolve(output, 'LICENSE'))
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
