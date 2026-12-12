// Verifica o build de produção (dist/) depois de `npm run build`.
// Uso: `npm run check:dist` (roda também no CI, após o build).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE } from '../config/base.ts';
import { CSP, REFERRER_POLICY } from '../src/seguranca/csp.ts';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const erros: string[] = [];
const falha = (mensagem: string): void => {
  erros.push(mensagem);
};
const ler = (arquivo: string): string | undefined =>
  existsSync(dist + arquivo) ? readFileSync(dist + arquivo, 'utf8') : undefined;
const atributo = (tag: string, nome: string): string | undefined =>
  new RegExp(`\\s${nome}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)?.[1];

const html = ler('index.html');
if (html === undefined) {
  console.error('dist/index.html não existe. Rode `npm run build` antes.');
  process.exit(1);
}

// 1. CSP única, igual à do módulo, antes de qualquer script/link/estilo.
const metasCsp = html.match(/<meta\s[^>]*http-equiv\s*=\s*"Content-Security-Policy"[^>]*>/gi) ?? [];
const tagCsp = metasCsp[0];
if (metasCsp.length !== 1 || tagCsp === undefined) {
  falha(`esperada 1 meta de CSP, encontradas ${String(metasCsp.length)}`);
} else {
  if (atributo(tagCsp, 'content') !== CSP) falha('CSP do build difere de src/seguranca/csp.ts');
  const primeiroRecurso = html.search(/<(script|link|style|base)\b/i);
  if (primeiroRecurso !== -1 && html.indexOf(tagCsp) > primeiroRecurso) {
    falha('a meta de CSP precisa vir antes de qualquer <script>, <link>, <style> ou <base>');
  }
}

// 2. Referrer.
const metaReferrer = /<meta\s[^>]*name\s*=\s*"referrer"[^>]*>/i.exec(html)?.[0] ?? '';
if (atributo(metaReferrer, 'content') !== REFERRER_POLICY) falha('meta referrer ausente ou errada');

// 3. Nada inline.
for (const [tag, atributos = '', corpo = ''] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (atributo(` ${atributos}`, 'src') === undefined || corpo.trim() !== '') {
    falha(`<script> inline: ${tag.slice(0, 120)}`);
  }
}
if (/<style\b|\sstyle\s*=/i.test(html)) falha('estilo inline (<style> ou style=)');
if (/\son[a-z]+\s*=|javascript:/i.test(html)) falha('handler on*= ou URL javascript: no HTML');

// 4. Todo src/href dentro da BASE.
for (const [, url = ''] of html.matchAll(/\s(?:src|href)\s*=\s*"([^"]*)"/gi)) {
  if (!url.startsWith(BASE)) falha(`src/href fora de ${BASE}: ${url}`);
}

// 5. Sem source maps publicados.
const mapas = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((a) => a.endsWith('.map'));
if (mapas.length > 0) falha(`arquivos .map em dist/: ${mapas.join(', ')}`);

// 6. Service worker: só pré-cache local.
const sw = ler('sw.js');
if (sw === undefined) {
  falha('dist/sw.js não foi gerado');
} else {
  // Estratégias de cache em tempo de execução são exportações nomeadas do Workbox
  // (não são minificadas): se aparecerem, há runtimeCaching configurado.
  if (/\b(NetworkFirst|NetworkOnly|CacheFirst|CacheOnly|StaleWhileRevalidate)\b/.test(sw)) {
    falha('sw.js usa cache em tempo de execução (runtimeCaching)');
  }
  const semComentarios = sw.replace(/\/\*[\s\S]*?\*\//g, '');
  const externa = /\bhttps?:\/\/[^\s"'`)]+/i.exec(semComentarios)?.[0];
  if (externa !== undefined) falha(`URL externa no sw.js: ${externa}`);
}
if (ler('registerSW.js') !== undefined) falha('dist/registerSW.js não deveria existir');

// 7. Manifesto.
const manifestoBruto = ler('manifest.webmanifest');
const manifesto = JSON.parse(manifestoBruto ?? '{}') as Record<string, unknown>;
if (manifesto.start_url !== BASE || manifesto.scope !== BASE) {
  falha(`manifest.webmanifest ausente ou com start_url/scope fora de ${BASE}`);
}
if (!/<link\s[^>]*rel\s*=\s*"manifest"[^>]*>/i.test(html)) falha('<link rel="manifest"> ausente');

if (erros.length > 0) {
  console.error('check:dist FALHOU');
  for (const erro of erros) console.error(`- ${erro}`);
  process.exit(1);
}
console.log('check:dist ok: CSP, referrer, nada inline, src/href na BASE, sem .map, sw.js só local.');
