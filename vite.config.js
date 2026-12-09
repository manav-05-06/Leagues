import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolveSiteUrl } from './src/seo/site.js'
import { homeShellHtml } from './src/seo/shell.js'

// Fills __SITE_URL__ in index.html before Vite parses it. Uses SITE_URL or
// VITE_SITE_URL when set, otherwise Vercel's production domain, so the build
// never depends on a setting someone forgot to add.
function siteUrlPlugin(siteUrl) {
  return {
    name: 'site-url',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replaceAll('__SITE_URL__', siteUrl),
    },
  }
}

// Bakes the home page's text and links into index.html, so Google sees them
// without running the app (the home page is served as a static file).
function homeShellPlugin() {
  return {
    name: 'home-shell',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace('<!--home-shell-->', homeShellHtml()),
    },
  }
}

// Dev only. Vite 8's dev server sends each pre-bundled dependency with its
// source map inlined, including the full original source of every file in it.
// That roughly triples what the browser downloads (react-dom 0.9 -> 3.1 MB,
// lucide-react 1.4 -> 4.6 MB) and doubled the home page's load time in dev.
// Returning an empty map drops it for node_modules/.vite/deps only; the app's
// own files keep their source maps.
function slimDevDepsPlugin() {
  return {
    name: 'slim-dev-deps',
    apply: 'serve',
    transform(code, id) {
      if (!id.includes('/node_modules/.vite/deps/')) return null
      return { code, map: { mappings: '' } }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }
  const siteUrl = resolveSiteUrl(env)

  return {
    plugins: [react(), siteUrlPlugin(siteUrl), homeShellPlugin(), slimDevDepsPlugin()],
    define: {
      // The app falls back to window.location.origin when this is empty.
      'import.meta.env.VITE_SITE_URL': JSON.stringify(env.VITE_SITE_URL || env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')),
    },
    server: {
      proxy: {
        // In dev the app always calls /api (see src/analyticsApi.js) and this
        // forwards it server-side, so the API's CORS list doesn't need localhost.
        // Target: VITE_API_URL when set (e.g. the Render API), else a local backend.
        // /api/push/* are this site's own functions (vercel dev), not the analytics API.
        '^/api/(?!push/)': {
          target: env.VITE_API_URL || 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  }
})
