// Gera src/catalogo/catalogo.json (da lista particular do Forja) e os desenhos de public/desenhos/
// (do Everkinetic, CC BY-SA 4.0). As fontes ficam fora deste repositório.
//
// Uso: `npm run catalogo -- <pasta>` (padrão: a pasta acima do app), com `catalogo-200.json`,
// `fontes/everkinetic/` (clone de https://github.com/everkinetic/data) e `fontes/everkinetic-png/`
// (PNG reduzidos da pasta src/ do clone, feitos por `fontes/reduzir-png.py`) dentro dela.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { converterCatalogo } from '../src/catalogo/converter.ts';
import { arquivosDoDesenho, problemasDoSvg, semFundoBranco } from '../src/catalogo/desenhos.ts';

const pasta = resolve(process.argv[2] ?? '..');
const raiz = fileURLToPath(new URL('../', import.meta.url));
const svgs = join(pasta, 'fontes', 'everkinetic', 'dist', 'svg');
const pngs = join(pasta, 'fontes', 'everkinetic-png');

const lerTexto = (caminho: string): string => readFileSync(caminho, 'utf8').replaceAll('\r\n', '\n');

const catalogo = converterCatalogo(JSON.parse(lerTexto(join(pasta, 'catalogo-200.json'))) as unknown);

// Lê e confere todos os desenhos antes de apagar ou gravar qualquer coisa.
const destinos = new Set(catalogo.flatMap((entrada) => arquivosDoDesenho(entrada.i) ?? []));
const desenhos = [...destinos].map((destino) => {
  const nome = basename(destino);
  if (nome.endsWith('.png')) return { destino, conteudo: readFileSync(join(pngs, nome)) };
  const svg = semFundoBranco(lerTexto(join(svgs, nome)));
  const problemas = problemasDoSvg(svg);
  if (problemas.length > 0) throw new Error(`${destino}: ${problemas.join(', ')}`);
  return { destino, conteudo: svg };
});

const saidaDesenhos = join(raiz, 'public', 'desenhos');
mkdirSync(saidaDesenhos, { recursive: true });
// Apaga só os desenhos: a LICENSE da pasta fica.
for (const nome of readdirSync(saidaDesenhos)) {
  if (/\.(svg|png)$/.test(nome)) rmSync(join(saidaDesenhos, nome));
}
for (const { destino, conteudo } of desenhos) writeFileSync(join(raiz, 'public', destino), conteudo);

const saidaCatalogo = join(raiz, 'src', 'catalogo', 'catalogo.json');
writeFileSync(saidaCatalogo, `${JSON.stringify(catalogo)}\n`);

console.log(
  `Catálogo: ${String(catalogo.length)} exercícios, ${(statSync(saidaCatalogo).size / 1024).toFixed(1)} KB. ` +
    `Desenhos: ${String(desenhos.length)} arquivos.`,
);
