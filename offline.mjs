import { readFileSync, writeFileSync } from 'node:fs';

const read = name => readFileSync('dist/' + name, 'utf8');
const html = read('index.html')
  .replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/,
    (_, path) => '<script type="module">' + read(path).replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/,
    (_, path) => '<style>' + read(path) + '</style>');
if (!html.includes('<script type="module">') || !html.includes('<style>') || html.includes('./assets/')) {
  throw new Error('Check Vite output for external assets');
}
writeFileSync('office-detective.html', html);
