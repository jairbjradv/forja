import { describe, expect, it } from 'vitest';
import { EQUIPAMENTOS, ESTABILIDADES, MUSCULOS_EXERCICIO } from '../dados/tipos';
import catalogo from './catalogo.json';
import { carregarCatalogo } from './carregar';
import type { EntradaCatalogo } from './converter';
import instrucoes from './instrucoes.json';

// O JSON é a saída versionada de `npm run catalogo`; aqui só se confere a integridade.
const entradas = catalogo as EntradaCatalogo[];

describe('catalogo.json versionado', () => {
  it('tem 5.632 entradas, com ids únicos e ordenados', () => {
    const ids = entradas.map((e) => e.i);
    expect(ids).toHaveLength(5632);
    expect(new Set(ids).size).toBe(5632);
    expect(ids).toEqual([...ids].sort());
  });

  it('todas as entradas têm nomes, enums e origem válidos', () => {
    const musculos: readonly (string | null)[] = [...MUSCULOS_EXERCICIO, null];
    const equipamentos: readonly (string | null)[] = [...EQUIPAMENTOS, null];
    const estabilidades: readonly (string | null)[] = [...ESTABILIDADES, null];
    const invalidas = entradas.filter(
      (e) =>
        e.p.trim() === '' ||
        e.e.trim() === '' ||
        !equipamentos.includes(e.q) ||
        !estabilidades.includes(e.s) ||
        (e.q === null) !== (e.s === null) ||
        !musculos.includes(e.m) ||
        e.x.some((x) => !MUSCULOS_EXERCICIO.includes(x) || x === e.m) ||
        new Set(e.x).size !== e.x.length,
    );
    expect(invalidas).toEqual([]);
  });

  it('conta 1.322 do exercisedb e 4.310 do opengym', () => {
    expect(entradas.filter((e) => e.o === 'exercisedb')).toHaveLength(1322);
    expect(entradas.filter((e) => e.o === 'opengym')).toHaveLength(4310);
  });

  it('não tem mídia nem links em nenhum arquivo versionado', () => {
    const proibido = /media\/|\.webp|\.mp4|http/i;
    expect(proibido.test(JSON.stringify(catalogo))).toBe(false);
    expect(proibido.test(JSON.stringify(instrucoes))).toBe(false);
  });
});

describe('instrucoes.json versionado', () => {
  it('tem as mesmas chaves do catálogo, com idioma e passos válidos', () => {
    const mapa = instrucoes as unknown as Record<string, [string, string[]]>;
    // Chaves numéricas saem em ordem numérica no JSON (regra do JavaScript): compara como conjunto.
    expect(Object.keys(mapa).sort()).toEqual(entradas.map((e) => e.i));
    const invalidas = Object.values(mapa).filter(([idioma, passos]) => !['pt', 'en'].includes(idioma) || passos.length === 0);
    expect(invalidas).toEqual([]);
  });
});

describe('carregarCatalogo', () => {
  it('carrega o mesmo conteúdo do arquivo', async () => {
    expect(await carregarCatalogo()).toHaveLength(5632);
  });
});
