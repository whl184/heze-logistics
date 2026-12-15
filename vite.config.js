import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';

export default defineConfig({
  base: process.env.VITE_GITHUB_PAGES === 'true' ? '/heze-logistics/' : '/',
  plugins: [uni.default ? uni.default() : uni()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.local-share/**',
        '**/.local-run/**',
        '**/data/**',
        '**/*.sqlite{,-wal,-shm}',
      ],
    },
    watch: { ignored: ['**/.local-share/**', '**/.local-run/**', '**/data/**'] },
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true },
      '/uploads': { target: 'http://127.0.0.1:3001', changeOrigin: true },
    },
  },
});
