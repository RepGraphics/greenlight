import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  reactStrictMode: true,
  basePath: '/' + (process.env.GITHUB_REPOSITORY?.split('/')[1] || 'streamcloud'),
};

export default withMDX(config);
