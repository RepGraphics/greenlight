import { NextConfig } from 'next'
import { resolve } from 'node:path'

const isWebBuild = process.env.BUILD_TARGET === 'web'
const isAndroidBuild = process.env.BUILD_TARGET === 'android'

const config: NextConfig = {
  output: 'export',
  turbopack: {root: resolve(__dirname, '../../..')},
  distDir: isAndroidBuild ? '../android-out' : isWebBuild ? '../web-out' : process.env.NODE_ENV === 'production' ? '../app' : '.next',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
}

export default config
