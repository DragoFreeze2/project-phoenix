import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
          if (id.includes('node_modules/react') || id.includes('node_modules/lucide-react')) return 'ui-vendor';
          if (id.includes('node_modules/adhan')) return 'prayer-vendor';
          return undefined;
        },
      },
    },
  },
});
