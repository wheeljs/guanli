import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

// 仅开发期：设置 WEBDAV_PROXY_TARGET 后，把 /webdav-proxy 转发到真实 WebDAV 服务，绕过浏览器 CORS 限制
const webdavProxyTarget = process.env.WEBDAV_PROXY_TARGET

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: webdavProxyTarget
    ? {
        proxy: {
          '/webdav-proxy': {
            target: webdavProxyTarget,
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/webdav-proxy/, ''),
          },
        },
      }
    : undefined,
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.spec.ts'],
  },
})
