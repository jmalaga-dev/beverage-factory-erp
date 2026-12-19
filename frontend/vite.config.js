import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Puerto de desarrollo del bloque 8010-8019 de la Fabrica (proyecto.json).
  // strictPort: si esta ocupado, avisa en vez de saltar a otro puerto.
  server: { port: 8012, strictPort: true },
})
