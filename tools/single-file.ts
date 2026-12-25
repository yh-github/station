/** Inlines the built script and styles into one page, dist/station.html, for places
 *  that host a single file. It cannot be installed or work offline: use dist/ for that. */
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../dist/${path}`, import.meta.url), 'utf8');
let script = '';
const page = read('index.html')
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '')
  .replace(/<script[^>]*registerSW\.js"[^>]*><\/script>/, '')
  .replace(/<script type="module"[^>]*src="\.\/([^"]+)"><\/script>/, (_, src: string) => {
    script = `<script type="module">${read(src).replaceAll('</script', '<\\/script')}</script>`;
    return '';
  })
  .replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)">/, (_, href: string) => `<style>${read(href)}</style>`)
  .replace('</body>', () => `${script}\n</body>`);
if (!script || /(src|href)="\.\//.test(page)) throw new Error('Some assets were not inlined');
writeFileSync(new URL('../dist/station.html', import.meta.url), page);
