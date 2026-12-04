/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: false,
  webpack: (config, { isServer, webpack }) => {
    config.resolve.alias.canvas = false;
    if (!isServer) {
      // pptxgenjs (PowerPoint export) mentions Node modules it never uses in the browser
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:/, (r) => { r.request = r.request.replace(/^node:/, ''); }));
      config.resolve.fallback = { ...(config.resolve.fallback || {}), fs: false, https: false, http: false, path: false, os: false, stream: false, zlib: false, url: false };
    }
    return config;
  },
};
