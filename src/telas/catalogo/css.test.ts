import { describe, expect, it } from 'vitest';
import { classesDoCss, problemasDoCssDoCatalogo } from './css';

const CATALOGO = 'src/telas/catalogo/catalogo.css';

describe('classesDoCss', () => {
  it('lê as classes dos seletores e ignora comentários e valores', () => {
    const css = `/* .comentario { } */
      .a, .b:hover > .c { margin: 0.5rem; content: '.fora'; }
      @media (min-width: 40rem) { .d[aria-pressed='true'] { color: #fff; } }`;
    expect([...classesDoCss(css)].sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('problemasDoCssDoCatalogo', () => {
  it('aceita classes com prefixo que ninguém mais define', () => {
    const folhas = { [CATALOGO]: '.catalogo-a { }', 'src/ui/ui.css': '.botao { }' };
    expect(problemasDoCssDoCatalogo(folhas, CATALOGO)).toEqual([]);
  });

  it('acusa classe sem prefixo e classe repetida em outra folha', () => {
    const folhas = {
      [CATALOGO]: '.opcoes { } .catalogo-b { }',
      'src/telas/exercicio/opcoes.css': '.opcoes { }',
      'src/ui/ui.css': '.catalogo-b { }',
    };
    expect(problemasDoCssDoCatalogo(folhas, CATALOGO)).toEqual([
      `.opcoes em ${CATALOGO} sem o prefixo catalogo-`,
      `.opcoes definida em ${CATALOGO} e em src/telas/exercicio/opcoes.css`,
      `.catalogo-b definida em ${CATALOGO} e em src/ui/ui.css`,
    ]);
  });

  it('acusa folha do catálogo ausente', () => {
    expect(problemasDoCssDoCatalogo({}, CATALOGO)).toEqual([`${CATALOGO} não encontrado`]);
  });
});
