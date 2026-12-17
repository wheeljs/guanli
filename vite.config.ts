import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

// 仅开发期：设置 WEBDAV_PROXY_TARGET 后，把 /webdav-proxy 转发到真实 WebDAV 服务，绕过浏览器 CORS 限制
const webdavProxyTarget = process.env.WEBDAV_PROXY_TARGET

/** 把 WebDAV 服务返回的同源绝对重定向改回 /webdav-proxy，避免浏览器跳到真实域名后触发 CORS 预检失败 */
function rewriteProxyLocation(location: string, target: string): string {
  try {
    const targetUrl = new URL(target)
    const locationUrl = new URL(location, targetUrl)
    if (locationUrl.origin !== targetUrl.origin) {
      return location
    }
    return `/webdav-proxy${locationUrl.pathname}${locationUrl.search}${locationUrl.hash}`
  } catch {
    return location
  }
}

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
            configure: (proxy) => {
              proxy.on('proxyRes', (proxyRes) => {
                const location = proxyRes.headers.location
                if (typeof location === 'string') {
                  proxyRes.headers.location = rewriteProxyLocation(location, webdavProxyTarget)
                }
              })
            },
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
