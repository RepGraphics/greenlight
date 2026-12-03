const {spawnSync} = require('node:child_process')
const {existsSync, rmSync} = require('node:fs')
const path = require('node:path')

const workspace = path.resolve(__dirname, '..')
const args = process.argv.slice(2)
const env = {...process.env, NODE_ENV: 'production', BUILD_TARGET: 'electron', NEXT_PUBLIC_BUILD_TARGET: 'electron'}
const electronEntries = ['app/main.js', 'app/preload.js'].map(file => path.join(workspace, file))

function run(entry, args, cwd = workspace) {
    const result = spawnSync(process.execPath, [require.resolve(entry), ...args], {cwd, env, stdio: 'inherit'})
    if (result.error) throw result.error
    if (result.status !== 0) process.exit(result.status ?? 1)
}

// Use the same renderer working directory as the web and Android exports.
run('next/dist/bin/next', ['build'], path.join(workspace, 'renderer'))
for (const entry of electronEntries) rmSync(entry, {force: true})
run('nextron/bin/webpack.config.cjs', [])
for (const entry of [...electronEntries, path.join(workspace, 'app/home/index.html')]) {
    if (!existsSync(entry)) throw new Error(`Missing V3 build output: ${entry}`)
}
if (!args.includes('--no-pack')) run('electron-builder/cli.js', args)
