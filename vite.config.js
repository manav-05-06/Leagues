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

// Dev only. Where the site's ESPN cache (api/espn.js, api/scores/day.js) comes
// from while developing:
//   default        the live site's cache (Vercel), so a laptop never sends
//                  ESPN its own traffic (that gets the network rate-limited)
//   DEV_ESPN_CACHE=local   run those two functions here, to work on them
//                  (these do call ESPN, a few times a minute at most)
//   DEV_ESPN_CACHE=<url>   another deployment, e.g. a Vercel preview
const ESPN_CACHE_PATHS = /^\/api\/(espn|scores\/day)(\?|$)/
const LIVE_SITE = 'https://leagues-fb.vercel.app'

function localEspnCachePlugin() {
  return {
    name: 'local-espn-cache',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = req.url && req.url.match(ESPN_CACHE_PATHS)
        if (!match) return next()
        try {
          const file = match[1] === 'espn' ? '/api/espn.js' : '/api/scores/day.js'
          const { default: handler } = await server.ssrLoadModule(file)
          const url = new URL(req.url, 'http://localhost')
          req.query = Object.fromEntries(url.searchParams)
          // The small part of Vercel's response helpers the functions use.
          res.status = (code) => { res.statusCode = code; return res }
          res.json = (body) => {
            if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(body))
            return res
          }
          await handler(req, res)
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // A value set on the command line wins over .env (e.g. VITE_API_URL=http://localhost:8000 npm run dev).
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const siteUrl = resolveSiteUrl(env)
  const espnCache = env.DEV_ESPN_CACHE || LIVE_SITE
  const localCache = espnCache === 'local'

  return {
    plugins: [react(), siteUrlPlugin(siteUrl), homeShellPlugin(), slimDevDepsPlugin(), ...(localCache ? [localEspnCachePlugin()] : [])],
    define: {
      // The app falls back to window.location.origin when this is empty.
      'import.meta.env.VITE_SITE_URL': JSON.stringify(env.VITE_SITE_URL || env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')),
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                // React, the router and React Query: most of the first download,
                // and they rarely change. In their own file, returning visitors
                // keep it cached across deploys and only fetch the app's code again.
                name: 'framework',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|@tanstack[\\/](query-core|react-query))[\\/]/,
              },
            ],
          },
        },
      },
    },
    server: {
      proxy: {
        // The ESPN cache: the live site's (see DEV_ESPN_CACHE above). Listed
        // first, and left out of the analytics rule below, which used to send
        // these to the analytics API (a 404 that broke every ESPN page in dev).
        ...(localCache ? {} : {
          '^/api/(espn|scores/day)(\\?|$)': { target: espnCache, changeOrigin: true, secure: true },
        }),
        // The analytics API: the app calls /api/analytics/* (src/analyticsApi.js),
        // as in production, where a Vercel rewrite does this same forwarding.
        // Target: VITE_API_URL when set (e.g. the Render API), else a local backend.
        '^/api/analytics/': {
          target: env.VITE_API_URL || 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/analytics/, ''),
        },
      },
    },
  }
})
