import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-addons',
              test: /node_modules[\\/]three[\\/]examples/,
              priority: 20,
              includeDependenciesRecursively: false,
            },
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three/,
              priority: 10,
            },
            {
              name: 'ui-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|lucide-react)/,
              priority: 10,
            },
            {
              name: 'prayer-vendor',
              test: /node_modules[\\/]adhan/,
              priority: 10,
            },
            {
              name: 'pdfjs-vendor',
              test: /node_modules[\\/]pdfjs-dist/,
              priority: 15,
            },
            {
              name: 'pdflib-vendor',
              test: /node_modules[\\/]pdf-lib/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
