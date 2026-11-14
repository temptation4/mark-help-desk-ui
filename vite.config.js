import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  // the hosted demo (npm run build:demo) uses relative asset paths, so it works under any GitHub Pages address
  base: process.env.VITE_DEMO === 'true' ? './' : '/',
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve('./src'),
    },
  },
  server: {
    // Always 5182: that is the address registered with Google for "Sign in with Google" (Authorized JavaScript origins), so another port would
    // break the Google button. strictPort makes it fail loudly if 5182 is taken instead of quietly picking another port.
    port: 5182,
    strictPort: true,
    // The browser only talks to this dev server (one origin, so no CORS config is needed), which forwards each call to the
    // right microservice: register and login go to the auth-service, everything else to the help-desk backend.
    // (The auth rule must come first: /api/v1/auth is also a prefix match for /api.)
    proxy: {
      // Payments are their own microservice (razorpay-payment-service). Must come before /api, which is a prefix match for it.
      '/api/payments': {
        // override with PAYMENT_URL=http://localhost:8033 npm run dev to point at another payment service
        target: process.env.PAYMENT_URL || 'http://localhost:8032',
        changeOrigin: true,
      },
      '/api/v1/auth': {
        // override with AUTH_URL=http://localhost:8097 npm run dev to point at another auth-service
        target: process.env.AUTH_URL || 'http://localhost:8090',
        changeOrigin: true,
      },
      '/api': {
        // override with BACKEND_URL=http://localhost:8096 npm run dev to point at another backend
        target: process.env.BACKEND_URL || 'http://localhost:8089',
        changeOrigin: true,
      },
    },
  },
})