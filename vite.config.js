import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// inlineDynamicImports：把 3D 场景打进同一个 JS 文件，
// 这样「下载礼物文件」可以把整个小屋内联成一个可离线打开的 HTML。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { rollupOptions: { output: { inlineDynamicImports: true } }, chunkSizeWarningLimit: 1600 },
})
