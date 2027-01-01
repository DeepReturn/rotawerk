import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Also writes the whole app into one rotawerk.html that works offline with a double click. */
const singleFile = (): Plugin => ({
  name: 'rotawerk-single-file',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.values(bundle);
    const page = files.find((f) => f.fileName === 'index.html');
    if (page?.type !== 'asset') throw new Error('index.html is missing');
    let html = String(page.source);
    for (const f of files) {
      if (f.type === 'chunk' && f.isEntry) html = html.replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${f.code.replace(/<\/script/gi, '<\\/script')}</script>`);
      if (f.type === 'asset' && f.fileName.endsWith('.css')) html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${String(f.source)}</style>`);
    }
    if (/(src|href)="\.\//.test(html)) throw new Error('A file is not part of rotawerk.html');
    this.emitFile({ type: 'asset', fileName: 'rotawerk.html', source: html });
  },
});

// Relative paths, so the built app also runs from a subfolder such as GitHub Pages.
// A classic worker, because browsers refuse module workers in a page opened from disk.
export default defineConfig({ base: './', plugins: [react(), singleFile()], worker: { format: 'iife' } });
