import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'
import { LIVE_UPDATE_SITE } from './src/utils/liveUpdate'

const packageJson = JSON.parse(readFileSync('./package.json', 'utf-8'))
const APP_VERSION = packageJson.version

// Troca o CACHE_NAME do sw.js ("prumo-v1" em public/) pela versão do app, para cada versão ter um cache próprio.
export const injectServiceWorkerVersion = (swContent: string, version: string): string =>
  swContent.replace(/const CACHE_NAME = ['"]prumo-[^'"]+['"];?/, `const CACHE_NAME = 'prumo-${version}';`)

// Plugin para injetar versão no Service Worker durante o build
const serviceWorkerVersionPlugin = () => {
  return {
    name: 'service-worker-version',
    writeBundle() {
      // Processar o sw.js no diretório dist após ser copiado do public/
      const swDistPath = resolve(__dirname, 'dist/sw.js')
      try {
        let swContent = readFileSync(swDistPath, 'utf-8')
        // Substituir qualquer versão (v1, v2, etc) pela versão atual do app
        swContent = injectServiceWorkerVersion(swContent, APP_VERSION)
        writeFileSync(swDistPath, swContent, 'utf-8')
      } catch (error) {
        // Arquivo pode não existir ainda, ignorar silenciosamente
        console.warn('Service Worker não encontrado em dist/, pulando injeção de versão')
      }
    }
  }
}

// The page's Content-Security-Policy (index.html) lists the hosts the app may call. A self-hosted build points
// VITE_API_BASE_URL at its own API, so that origin is added to connect-src at build time; without it the browser
// blocks every API request. Nothing changes when the variable is unset or already covered by the policy.
// `extraOrigins` go the same way: the Android app (origin https://localhost) reads the over-the-air manifest from the
// site (P42), which 'self' does not cover there.
export const apiOriginCspPlugin = (apiBaseUrl: string | undefined, extraOrigins: readonly string[] = []) => {
  return {
    name: 'api-origin-csp',
    transformIndexHtml(html: string) {
      const origins: string[] = []
      for (const candidate of [apiBaseUrl ?? '', ...extraOrigins]) {
        try {
          const url = new URL(candidate)
          if (url.protocol === 'https:' || url.protocol === 'http:') origins.push(url.origin)
        } catch {
          // not a URL: nothing to add
        }
      }
      if (origins.length === 0) return html
      return html.replace(/connect-src ([^;"]*)/, (match: string, sources: string) => {
        const known = sources.split(/\s+/)
        const missing = origins.filter((origin, i) => !known.includes(origin) && origins.indexOf(origin) === i)
        return missing.length === 0 ? match : `connect-src ${sources.trimEnd()} ${missing.join(' ')}`
      })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), serviceWorkerVersionPlugin(), apiOriginCspPlugin(loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL, [LIVE_UPDATE_SITE])],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(packageJson.version),
  },
  build: {
    // Optimize chunk splitting for better caching
    rollupOptions: {
      output: {
        manualChunks: {
          // Vendor chunks
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'firebase-vendor': ['firebase/app', 'firebase/firestore', 'firebase/auth', 'firebase/analytics'],
          'ui-vendor': ['recharts', '@radix-ui/react-popover', 'cmdk'],
          'utils-vendor': ['date-fns', 'zod', 'react-hook-form', '@hookform/resolvers'],
        },
        // Ensure consistent chunk file names
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
    // Increase chunk size warning limit
    chunkSizeWarningLimit: 1000,
    // Source maps for production debugging (can be disabled for smaller builds)
    sourcemap: false,
    // Minify (using esbuild which is built-in, faster than terser)
    minify: 'esbuild',
    // Ensure assets are properly handled
    assetsDir: 'assets',
    // Build target for better compatibility
    target: 'esnext',
    // Ensure proper module format
    modulePreload: {
      polyfill: true,
    },
  },
  // Optimize dependencies
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom'],
  },
}))
