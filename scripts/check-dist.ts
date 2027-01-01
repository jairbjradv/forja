// Verifica o build de produção (dist/) depois de `npm run build`.
// Uso: `npm run check:dist` (roda também no CI, após o build).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE } from '../config/base.ts';
import { arquivosDoDesenho, problemasDoSvg } from '../src/catalogo/desenhos.ts';
import {
  chunksDoCatalogo,
  estaNoPrecache,
  foraDoPrecache,
  problemasDoControle,
  problemasDosDesenhos,
} from '../src/catalogo/precache.ts';
import { CSP, REFERRER_POLICY } from '../src/seguranca/csp.ts';
import { problemasDoCssDoCatalogo } from '../src/telas/catalogo/css.ts';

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
  for (const problema of problemasDoControle(sw)) falha(problema);
  const semComentarios = sw.replace(/\/\*[\s\S]*?\*\//g, '');
  // O Workbox ignora sem erro o que passa de 2 MiB: o catálogo (busca offline) tem de estar no pré-cache.
  const arquivosDist = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((a) => a.replaceAll('\\', '/'));
  const chunksCatalogo = chunksDoCatalogo(arquivosDist);
  if (chunksCatalogo.length === 0) {
    falha('chunk do catálogo (assets/catalogo-*.js) não encontrado em dist/');
  }
  for (const chunk of chunksCatalogo) {
    if (!estaNoPrecache(sw, chunk)) falha(`chunk do catálogo fora do pré-cache do sw.js: ${chunk}`);
  }
  for (const arquivo of foraDoPrecache(sw, arquivosDist)) falha(`arquivo de dist/ fora do pré-cache do sw.js: ${arquivo}`);
  // Desenhos: os que o catálogo promete existem, estão no pré-cache e não trazem código nem link.
  const catalogo = JSON.parse(readFileSync(new URL('../src/catalogo/catalogo.json', import.meta.url), 'utf8')) as {
    i: string;
  }[];
  const desenhos = [...new Set(catalogo.flatMap(({ i }) => arquivosDoDesenho(i) ?? []))];
  for (const problema of problemasDosDesenhos(sw, arquivosDist, desenhos)) falha(problema);
  if (!arquivosDist.includes('desenhos/LICENSE')) falha('licença dos desenhos ausente em dist/desenhos/');
  for (const arquivo of arquivosDist.filter((a) => a.startsWith('desenhos/') && a !== 'desenhos/LICENSE')) {
    if (!desenhos.includes(arquivo)) falha(`desenho sem exercício no catálogo: ${arquivo}`);
    if (arquivo.endsWith('.png')) continue;
    for (const problema of problemasDoSvg(ler(arquivo) ?? '')) falha(`${arquivo}: ${problema}`);
  }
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

// 8. CSS do catálogo: classes só com o prefixo dele e sem repetir nome de outra folha (não vaza para outras telas).
const raiz = fileURLToPath(new URL('../', import.meta.url));
const folhas: Record<string, string> = {};
for (const arquivo of readdirSync(`${raiz}src`, { recursive: true, encoding: 'utf8' })) {
  const caminho = `src/${arquivo.replaceAll('\\', '/')}`;
  if (caminho.endsWith('.css')) folhas[caminho] = readFileSync(raiz + caminho, 'utf8');
}
for (const problema of problemasDoCssDoCatalogo(folhas, 'src/telas/catalogo/catalogo.css')) falha(`CSS: ${problema}`);

if (erros.length > 0) {
  console.error('check:dist FALHOU');
  for (const erro of erros) console.error(`- ${erro}`);
  process.exit(1);
}
console.log('check:dist ok: CSP, referrer, nada inline, src/href na BASE, sem .map, sw.js só local, catálogo e desenhos no pré-cache, CSS do catálogo sem vazar.');
