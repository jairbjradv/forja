import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Desenho } from './Desenho';

const fontes = (raiz: HTMLElement): (string | null)[] => [...raiz.querySelectorAll('img')].map((i) => i.getAttribute('src'));
const arquivo = (nome: string): string => `${import.meta.env.BASE_URL}desenhos/${nome}.svg`;

describe('Desenho', () => {
  it('mostra as duas posições em <img> de arquivos do próprio app, sem estilo inline', () => {
    const { container } = render(<Desenho catalogoId="f001" />);
    expect(fontes(container)).toEqual([arquivo('0042-relaxation'), arquivo('0042-tension')]);
    expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('alt'))).toEqual(['', '']);
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
  });

  it('com nome, descreve cada posição para o leitor de tela', () => {
    const { getByRole } = render(<Desenho catalogoId="f001" nome="Supino" />);
    expect(getByRole('img', { name: 'Supino: posição inicial' })).toBeInTheDocument();
    expect(getByRole('img', { name: 'Supino: posição final' })).toBeInTheDocument();
  });

  it('a miniatura é uma imagem só, a posição final', () => {
    const { container } = render(<Desenho catalogoId="f001" miniatura="x" />);
    expect(fontes(container)).toEqual([arquivo('0042-tension')]);
    expect(container.querySelector('img')).toHaveClass('x');
  });

  it('isométrico: uma imagem, descrita como posição mantida, e a mesma na miniatura', () => {
    const prancha = `${import.meta.env.BASE_URL}desenhos/unk-848-tension.png`;
    const tela = render(<Desenho catalogoId="f117" nome="Prancha" />);
    expect(fontes(tela.container)).toEqual([prancha]);
    expect(tela.getByRole('img', { name: 'Prancha: posição mantida' })).toBeInTheDocument();
    tela.unmount();
    expect(fontes(render(<Desenho catalogoId="f117" miniatura="x" />).container)).toEqual([prancha]);
  });

  it.each([null, '0001', 'f002', 'f201'])('não mostra nada para %s', (id) => {
    const { container } = render(<Desenho catalogoId={id} />);
    expect(container).toBeEmptyDOMElement();
  });
});
