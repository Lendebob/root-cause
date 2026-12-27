import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps asset paths relative, so the build works on GitHub Pages
// under any repository name and from a plain static folder.
export default defineConfig({
  base: './',
  plugins: [react()],
});
