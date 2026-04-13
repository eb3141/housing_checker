import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/housing_checker/',
  build: {
    outDir: 'dist',
  },
})
