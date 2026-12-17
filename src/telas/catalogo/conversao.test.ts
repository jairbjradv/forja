import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../../catalogo/carregar';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { MAX_NOME, criarContexto, validarRegistro } from '../../dados/esquema';
import { buscar, criarIndice, normalizar } from './busca';
import { estabilidadeSugerida, incrementoPadrao, nomeDoCatalogo, valoresDoCatalogo } from './conversao';
import { regiaoDoMusculo } from './regioes';

function entrada(extra: Partial<EntradaCatalogo> = {}): EntradaCatalogo {
  return { i: '1', p: 'Supino', e: 'bench press', q: 'barra', s: 'media', m: 'peito', x: [], o: 'opengym', ...extra };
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
    expect(incrementoPadrao('halter')).toBe(2);
    expect(incrementoPadrao('barra')).toBe(2.5);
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
  it('sem equipamento e sem músculo principal vira "Outros"', () => {
    expect(valoresDoCatalogo(entrada({ q: null, s: null, m: null, x: ['quadriceps', 'outros'] }))).toMatchObject({
      equipamento: 'outros',
      estabilidade: 'media',
      principais: ['outros'],
      secundarios: ['quadriceps'],
    });
  });

  // O catálogo é fixo e vem com o app: todo item precisa virar um exercício que o banco aceita.
  it('todos os itens do catálogo viram um exercício válido para o esquema', async () => {
    const catalogo = await carregarCatalogo();
    expect(catalogo.length).toBeGreaterThan(5000);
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
