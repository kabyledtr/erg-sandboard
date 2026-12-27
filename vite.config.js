// Link previews need the full address of the site. Vercel gives it at build time;
// anywhere else, set SITE_URL.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL, site = (process.env.SITE_URL || (host ? `https://${host}` : '')).replace(/\/$/, '')
export default {
  build: { chunkSizeWarningLimit: 1500 },
  plugins: [{ name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE%', site) }]
}
