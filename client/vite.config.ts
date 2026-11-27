import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ["node-forge"],
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            const ct = req.headers['content-type'] ?? '';
            if (ct.startsWith('multipart/form-data')) {
              proxyReq.removeHeader('Content-Length');
            }
          });
        },
      },
    },
  },
})
