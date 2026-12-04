/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: false,
  // some phones and browsers ask for these fixed addresses
  async rewrites() {
    return [
      { source: '/apple-touch-icon.png', destination: '/app-icon/apple-touch-icon.png' },
      { source: '/apple-touch-icon-precomposed.png', destination: '/app-icon/apple-touch-icon.png' },
      { source: '/favicon.ico', destination: '/app-icon/favicon-32.png' },
    ];
  },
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
