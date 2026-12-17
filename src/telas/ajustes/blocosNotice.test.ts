import { describe, expect, it } from 'vitest';
import { lerBlocos } from './blocosNotice';

describe('lerBlocos', () => {
  it('separa títulos, parágrafos (juntando linhas) e blocos de licença', () => {
    const blocos = lerBlocos(
      ['# Topo', '', 'Linha um', 'linha dois', '', '## Seção', 'Texto', '```', 'MIT', '', 'Copyright', '```', 'Fim'].join('\n'),
    );
    expect(blocos).toEqual([
      { tipo: 'paragrafo', texto: 'Linha um linha dois' },
      { tipo: 'titulo', texto: 'Seção' },
      { tipo: 'paragrafo', texto: 'Texto' },
      { tipo: 'licenca', texto: 'MIT\n\nCopyright' },
      { tipo: 'paragrafo', texto: 'Fim' },
    ]);
  });

  it('aceita quebra de linha do Windows e não perde um parágrafo no fim', () => {
    expect(lerBlocos('## A\r\nB\r\n')).toEqual([
      { tipo: 'titulo', texto: 'A' },
      { tipo: 'paragrafo', texto: 'B' },
    ]);
  });

  it('um # no meio de um parágrafo encerra o parágrafo anterior', () => {
    expect(lerBlocos('Antes\n# Novo\nDepois')).toEqual([
      { tipo: 'paragrafo', texto: 'Antes' },
      { tipo: 'paragrafo', texto: 'Depois' },
    ]);
  });

  it('um bloco de licença aberto mas não fechado é ignorado (sem inventar texto)', () => {
    expect(lerBlocos('Texto\n```\nsem fim')).toEqual([{ tipo: 'paragrafo', texto: 'Texto' }]);
  });
});
