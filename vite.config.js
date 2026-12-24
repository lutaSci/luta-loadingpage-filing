import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { resolveDeployment } from './src/config/deployment.js'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Validate before bundling; a broken QA build must not fall back to production.
  resolveDeployment({ ...loadEnv(mode, rootDir, 'VITE_'), ...process.env })
  return {
  build: {
    copyPublicDir: mode !== 'website',
    // The legacy WebGL homepage is lazy-loaded and currently 863 kB raw / 233 kB gzip.
    // Keep a tight explicit ceiling until that compatibility route is retired.
    chunkSizeWarningLimit: 880,
  },
  plugins: [
    react(),
    tailwindcss({
      config: {
        theme: {
          extend: {
            keyframes: {
              glitch: {
                "0%": { "clip-path": "inset(20% 0 50% 0)" },
                "5%": { "clip-path": "inset(10% 0 60% 0)" },
                "10%": { "clip-path": "inset(15% 0 55% 0)" },
                "15%": { "clip-path": "inset(25% 0 35% 0)" },
                "20%": { "clip-path": "inset(30% 0 40% 0)" },
                "25%": { "clip-path": "inset(40% 0 20% 0)" },
                "30%": { "clip-path": "inset(10% 0 60% 0)" },
                "35%": { "clip-path": "inset(15% 0 55% 0)" },
                "40%": { "clip-path": "inset(25% 0 35% 0)" },
                "45%": { "clip-path": "inset(30% 0 40% 0)" },
                "50%": { "clip-path": "inset(20% 0 50% 0)" },
                "55%": { "clip-path": "inset(10% 0 60% 0)" },
                "60%": { "clip-path": "inset(15% 0 55% 0)" },
                "65%": { "clip-path": "inset(25% 0 35% 0)" },
                "70%": { "clip-path": "inset(30% 0 40% 0)" },
                "75%": { "clip-path": "inset(40% 0 20% 0)" },
                "80%": { "clip-path": "inset(20% 0 50% 0)" },
                "85%": { "clip-path": "inset(10% 0 60% 0)" },
                "90%": { "clip-path": "inset(15% 0 55% 0)" },
                "95%": { "clip-path": "inset(25% 0 35% 0)" },
                "100%": { "clip-path": "inset(30% 0 40% 0)" },
              },
            },
            animation: {
              "glitch-after": "glitch var(--after-duration) infinite linear alternate-reverse",
              "glitch-before": "glitch var(--before-duration) infinite linear alternate-reverse",
            },
          },
        },
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, './src'),
    },
  },
  assetsInclude: ['**/*.md'], // 支持Markdown文件作为资源
  }
})
