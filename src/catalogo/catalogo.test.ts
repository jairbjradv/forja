import { describe, expect, it } from 'vitest';
import licenca from '../../public/desenhos/LICENSE?raw';
import { EQUIPAMENTOS, ESTABILIDADES, GRUPOS_MUSCULARES } from '../dados/tipos';
import catalogo from './catalogo.json';
import { carregarCatalogo } from './carregar';
import type { EntradaCatalogo } from './converter';
import { arquivosDoDesenho, problemasDoSvg } from './desenhos';

// O JSON e os desenhos são a saída versionada de `npm run catalogo`; aqui só se confere a integridade.
const entradas = catalogo as EntradaCatalogo[];
const arquivos = import.meta.glob<string>('../../public/desenhos/*.svg', { query: '?raw', import: 'default', eager: true });
// Só os nomes: nada é carregado.
const publicados = Object.keys(import.meta.glob('../../public/desenhos/*.{svg,png}', { query: '?url' })).map((caminho) =>
  caminho.replace('../../public/', ''),
);
const svgs = new Map(Object.entries(arquivos).map(([caminho, svg]) => [caminho.replace('../../public/', ''), svg]));

describe('catalogo.json versionado', () => {
  it('tem os 203 exercícios, de f001 a f203, em ordem', () => {
    expect(entradas.map((e) => e.i)).toEqual(Array.from({ length: 203 }, (_, n) => `f${String(n + 1).padStart(3, '0')}`));
  });

  it('todas as entradas têm só os campos esperados, com nomes e enums válidos', () => {
    const musculos: readonly string[] = GRUPOS_MUSCULARES;
    const invalidas = entradas.filter(
      (e) =>
        Object.keys(e).sort().join() !== 'e,i,m,p,q,s,x' ||
        e.p.trim() === '' ||
        e.e.trim() === '' ||
        !EQUIPAMENTOS.includes(e.q) ||
        !ESTABILIDADES.includes(e.s) ||
        !musculos.includes(e.m) ||
        e.x.some((x) => !musculos.includes(x) || x === e.m) ||
        new Set(e.x).size !== e.x.length,
    );
    expect(invalidas).toEqual([]);
    expect(new Set(entradas.map((e) => e.p.toLowerCase())).size).toBe(entradas.length);
  });
});

describe('desenhos publicados', () => {
  const comDesenho = entradas.filter((e) => arquivosDoDesenho(e.i) !== null);
  const esperados = [...new Set(comDesenho.flatMap((e) => arquivosDoDesenho(e.i) ?? []))].sort();

  it('há um arquivo para cada posição prometida, e nenhum a mais', () => {
    expect(comDesenho).toHaveLength(115);
    expect([...publicados].sort()).toEqual(esperados);
  });

  it('nenhum SVG tem código, estilo ou referência externa', () => {
    expect([...svgs].filter(([, svg]) => problemasDoSvg(svg).length > 0).map(([caminho]) => caminho)).toEqual([]);
  });

  it('a pasta leva a licença e o crédito dos desenhos', () => {
    expect(licenca).toContain('Everkinetic, de Greg Priday');
    expect(licenca).toContain('CC BY-SA 4.0');
  });
});

describe('carregarCatalogo', () => {
  it('carrega o mesmo conteúdo do arquivo', async () => {
    expect(await carregarCatalogo()).toEqual(catalogo);
  });
});
