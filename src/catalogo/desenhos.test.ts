import { describe, expect, it } from 'vitest';
import { arquivosDoDesenho, problemasDoSvg, semFundoBranco } from './desenhos';

describe('arquivosDoDesenho', () => {
  it('dá as duas posições, na ordem do movimento', () => {
    expect(arquivosDoDesenho('f001')).toEqual(['desenhos/0042-relaxation.svg', 'desenhos/0042-tension.svg']);
  });

  it('os que só existem na pasta src/ da fonte são PNG', () => {
    expect(arquivosDoDesenho('f012')).toEqual(['desenhos/ai-0047-relaxation.png', 'desenhos/ai-0047-tension.png']);
  });

  it('a prancha, isométrica, tem uma posição só', () => {
    expect(arquivosDoDesenho('f117')).toEqual(['desenhos/unk-848-tension.png']);
  });

  it.each([null, '', 'f002', 'f201', 'f999', '0042', 'cat-123', '../f001', 'F001', 'constructor', '__proto__'])(
    'sem desenho: %s',
    (id) => {
      expect(arquivosDoDesenho(id)).toBeNull();
    },
  );
});

describe('semFundoBranco', () => {
  const abre = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">';

  it('tira só a camada branca de fundo e mantém o traço', () => {
    const svg = `${abre}<g fill="#FFF"><path d="M0 0h1v1H0z"/></g><g fill="#333"><path d="M0 0"/></g></svg>`;
    expect(semFundoBranco(svg)).toBe(`${abre}<g fill="#333"><path d="M0 0"/></g></svg>`);
  });

  it('não mexe em branco que venha por cima do traço (mudaria o desenho)', () => {
    const svg = `${abre}<g fill="#333"><path d="M0 0"/></g><g fill="#FFF"><path d="M0 0"/></g></svg>`;
    expect(semFundoBranco(svg)).toBe(svg);
  });
});

describe('problemasDoSvg', () => {
  const svg = (dentro: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">${dentro}</svg>`;

  it('aceita formas e máscara interna', () => {
    expect(problemasDoSvg(svg('<mask id="a"><path d="M0 0"/></mask><g mask="url(#a)"><circle r="1"/></g>'))).toEqual([]);
  });

  it.each([
    '<script>alert(1)</script>',
    '<svg:script/>',
    '<style>a{}</style>',
    '<foreignObject/>',
    '<image href="x.png"/>',
    '<use xlink:href="#a"/>',
    '<rect onload="x()"/>',
    '<rect style="fill:red"/>',
    '<rect fill="url(https://exemplo.org/a)"/>',
    '<a href="javascript:x"/>',
    '<set attributeName="x"/>',
  ])('recusa %s', (dentro) => {
    expect(problemasDoSvg(svg(dentro))).not.toEqual([]);
  });

  it('recusa o que não é um SVG puro', () => {
    expect(problemasDoSvg('<html></html>')).not.toEqual([]);
    expect(problemasDoSvg(`<!DOCTYPE svg>${svg('')}`)).not.toEqual([]);
  });
});
