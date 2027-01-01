import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    target: ['chrome100', 'safari16', 'firefox103'],
    sourcemap: false
  }
})
