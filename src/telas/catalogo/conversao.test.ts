import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../../catalogo/carregar';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { MAX_NOME, criarContexto, validarRegistro } from '../../dados/esquema';
import { buscar, criarIndice, normalizar } from './busca';
import { INCREMENTO_PADRAO_KG, estabilidadeSugerida, idNoCatalogo, nomeDoCatalogo, valoresDoCatalogo } from './conversao';
import { regiaoDoMusculo } from './regioes';

function entrada(extra: Partial<EntradaCatalogo> = {}): EntradaCatalogo {
  return { i: '1', p: 'Supino', e: 'bench press', q: 'barra', s: 'media', m: 'peito', x: [], ...extra };
}

describe('normalizar e buscar', () => {
  it('tira acento, maiúsculas e espaços repetidos', () => {
    expect(normalizar('  Elevação   LATERAL ')).toBe('elevacao lateral');
    expect(normalizar('Pé-de-ganso ÇÃO')).toBe('pe-de-ganso cao');
  });

  it('exige todas as palavras e põe quem começa pelo texto primeiro', () => {
    const indice = criarIndice([
      entrada({ i: '1', p: 'Remada com barra', e: 'barbell row' }),
      entrada({ i: '2', p: 'Barra fixa', e: 'pull up' }),
      entrada({ i: '3', p: 'Barra', e: 'bar' }),
    ]);
    expect(buscar(indice, 'barra', null).map((e) => e.i)).toEqual(['2', '3', '1']);
    expect(buscar(indice, 'remada barra', null).map((e) => e.i)).toEqual(['1']);
    expect(buscar(indice, '', null)).toHaveLength(3);
    expect(buscar(indice, '   ', null)).toHaveLength(3);
  });
});

describe('regiões', () => {
  it('liga cada músculo a uma região; outros e cardio ficam fora', () => {
    expect(regiaoDoMusculo('quadriceps')).toBe('pernas');
    expect(regiaoDoMusculo('adutores')).toBe('pernas');
    expect(regiaoDoMusculo('trapezio')).toBe('costas');
    expect(regiaoDoMusculo('lombar')).toBe('costas');
    expect(regiaoDoMusculo('antebraco')).toBe('bracos');
    expect(regiaoDoMusculo('abdomen')).toBe('abdomen');
    expect(regiaoDoMusculo('outros')).toBeNull();
    expect(regiaoDoMusculo(null)).toBeNull();
  });
});

describe('sugestões do cadastro', () => {
  it('estabilidade e incremento pelo equipamento', () => {
    expect(['maquina', 'polia', 'smith'].map((e) => estabilidadeSugerida(e as 'maquina'))).toEqual(['alta', 'alta', 'alta']);
    expect(['barra', 'halter', 'peso_corporal', 'outros'].map((e) => estabilidadeSugerida(e as 'barra'))).toEqual([
      'media',
      'media',
      'media',
      'media',
    ]);
    expect(INCREMENTO_PADRAO_KG).toBe(2);
  });
});

describe('nomeDoCatalogo', () => {
  it('corta com reticências os nomes acima do limite do esquema', () => {
    const longo = `${'a'.repeat(MAX_NOME - 1)} b${'c'.repeat(20)}`;
    const nome = nomeDoCatalogo(entrada({ p: longo }));
    expect(nome.length).toBeLessThanOrEqual(MAX_NOME);
    expect(nome.endsWith('…')).toBe(true);
    expect(nomeDoCatalogo(entrada({ p: 'Curto' }))).toBe('Curto');
  });

  it('não corta no meio de um emoji', () => {
    const nome = nomeDoCatalogo(entrada({ p: `${'a'.repeat(MAX_NOME - 2)}😀😀😀` }));
    expect(nome.length).toBeLessThanOrEqual(MAX_NOME);
    expect(nome).not.toMatch(/\p{Cs}/u);
  });
});

describe('valoresDoCatalogo', () => {
  it('leva equipamento, estabilidade e músculos, sem o principal nos secundários', () => {
    expect(valoresDoCatalogo(entrada({ i: 'f009', x: ['triceps', 'peito'] }))).toMatchObject({
      catalogoId: 'f009',
      equipamento: 'barra',
      estabilidade: 'media',
      principais: ['peito'],
      secundarios: ['triceps'],
    });
  });

  // O catálogo é fixo e vem com o app: todo item precisa virar um exercício que o banco aceita.
  it('todos os itens do catálogo viram um exercício válido para o esquema', async () => {
    const catalogo = await carregarCatalogo();
    expect(catalogo.length).toBe(203);
    const contexto = criarContexto(new Date('2026-12-14T15:00:00.000Z'));
    const invalidos: string[] = [];
    for (const item of catalogo) {
      const v = valoresDoCatalogo(item);
      try {
        validarRegistro(
          'exercicio',
          {
            id: '00000000-0000-4000-8000-000000000001',
            atualizado_em: '2026-12-14T15:00:00.000Z',
            excluido: false,
            catalogo_id: v.catalogoId,
            nome: v.nome,
            equipamento: v.equipamento,
            estabilidade: v.estabilidade,
            incremento_kg: v.incremento,
            musculos_principais: v.principais,
            musculos_secundarios: v.secundarios,
          },
          'exercicio',
          contexto,
        );
      } catch {
        invalidos.push(item.i);
      }
    }
    expect(invalidos).toEqual([]);
  });
});

describe('idNoCatalogo (desenho na tela)', () => {
  const catalogo = [entrada({ i: 'f001', p: 'Elevação lateral' }), entrada({ i: 'f201', p: 'Rosca Bayesian' })];

  it.each([
    ['sem catalogo_id, pelo nome', null, 'ELEVACAO  lateral', 'f001'],
    ['id do catálogo anterior, pelo nome', '0334', 'Elevação lateral', 'f001'],
    ['o id do catálogo vale mais que o nome', 'f201', 'Elevação lateral', 'f201'],
    ['nome diferente', null, 'Elevação lateral na polia', null],
  ])('%s', (_caso, catalogo_id, nome, esperado) => {
    expect(idNoCatalogo(catalogo, { catalogo_id, nome })).toBe(esperado);
  });
});
