import { describe, expect, it } from 'vitest';
import json from '../../catalogo/catalogo.json';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { METAS, type DadosPrioridade } from '../fadiga';
import { TETO_SESSAO_PADRAO } from '../fadiga/parametros';
import {
  GRUPOS_MUSCULARES,
  NIVEIS_PLANO,
  PREFERENCIAS_EQUIPAMENTO,
  type DiaSemana,
  type GrupoMuscular,
  type NivelPlano,
  type PreferenciaEquipamento,
} from '../../dados/tipos';
import { PADROES } from './curada';
import { LEG_PRESS, acharNaLista, distanciaDoEquipamento, ordenarOpcoes, opcoesDoPadrao } from './escolha';
import {
  DIRETAS_EM_FOCO,
  MIN_EXERCICIOS_POR_SESSAO,
  MUSCULOS_DA_SESSAO,
  RESERVA_POR_MUSCULO,
  TETO_SERIES_SESSAO,
  abaixoDaMeta,
  temTreinoCurto,
  divisaoDosDias,
  montarPlano,
  nivelDaExperiencia,
  volumeDoPlano,
  type PedidoPlano,
  type TreinoPlano,
} from './montar';
import { prioridadesDoPlano } from './prioridades';

const catalogo = json as readonly EntradaCatalogo[];
/** O nível de prioridade do músculo num plano sem nada gravado. */
const prioridadeDoPlano = (musculo: GrupoMuscular, enfases: readonly GrupoMuscular[]) =>
  prioridadesDoPlano(enfases).get(musculo)?.nivel ?? 'manutencao';
const porId = new Map(catalogo.map((e) => [e.i, e]));
const TODOS_OS_DIAS: readonly DiaSemana[] = [1, 2, 3, 4, 5, 6, 0];
const ENFASES: readonly (readonly GrupoMuscular[])[] = [
  [],
  ['gluteos'],
  ['peito', 'biceps'],
  ['ombros', 'costas', 'triceps'],
  ['quadriceps', 'posteriores', 'gluteos'],
  // Cada músculo sozinho.
  ...GRUPOS_MUSCULARES.map((m) => [m]),
];

function pedido(parcial: Partial<PedidoPlano> = {}): PedidoPlano {
  return { nivel_plano: 2, enfases: [], dias_semana: [1, 2, 4, 5], equipamento: 'tanto_faz', ...parcial };
}

/** Todas as combinações de perfil: nível × dias × ênfase × equipamento. */
const PERFIS = NIVEIS_PLANO.flatMap((nivel_plano) =>
  [2, 3, 4, 5, 6, 7].flatMap((dias) =>
    ENFASES.flatMap((enfases) =>
      PREFERENCIAS_EQUIPAMENTO.map((equipamento) =>
        pedido({ nivel_plano, enfases, equipamento, dias_semana: TODOS_OS_DIAS.slice(0, dias) }),
      ),
    ),
  ),
);

function contadoNoTreino(treino: TreinoPlano): Map<GrupoMuscular, number> {
  return new Map(volumeDoPlano([treino]));
}

describe('lista curada', () => {
  const linhas = Object.entries(PADROES).flatMap(([musculo, padroes]) =>
    padroes.flatMap((p) => p.niveis.flatMap((ids) => ids.map((id) => ({ musculo, id })))),
  );

  it('só tem exercícios do catálogo, no músculo principal certo e sem repetir', () => {
    for (const { musculo, id } of linhas) expect([id, porId.get(id)?.m]).toEqual([id, musculo]);
    expect(new Set(linhas.map((l) => l.id)).size).toBe(linhas.length);
    expect(linhas.length).toBeGreaterThanOrEqual(150);
  });

  it('tem todos os grupos, cada padrão com opção nos níveis 1 e 2', () => {
    for (const musculo of GRUPOS_MUSCULARES) {
      for (const padrao of PADROES[musculo]) {
        expect(padrao.niveis[0].length).toBeGreaterThan(0);
        expect(padrao.niveis[1].length).toBeGreaterThan(0);
      }
    }
  });

  it('acharNaLista diz o padrão e o nível; fora da lista é null', () => {
    expect(acharNaLista('f008')).toMatchObject({ musculo: 'peito', nivel: 1 });
    expect(acharNaLista('f001')).toMatchObject({ musculo: 'peito', nivel: 3 });
    expect(acharNaLista('f117')).toBeNull();
  });
});

describe('escolha do exercício', () => {
  it('distância do equipamento preferido', () => {
    expect(distanciaDoEquipamento('tanto_faz', 'barra')).toBe(0);
    expect(distanciaDoEquipamento('maquina', 'smith')).toBe(0);
    expect(distanciaDoEquipamento('maquina', 'halter')).toBe(1);
    expect(distanciaDoEquipamento('livre', 'peso_corporal')).toBe(0);
    expect(distanciaDoEquipamento('livre', 'polia')).toBe(1);
    expect(distanciaDoEquipamento('barra', 'barra')).toBe(0);
    expect(distanciaDoEquipamento('barra', 'halter')).toBe(1);
    expect(distanciaDoEquipamento('barra', 'maquina')).toBe(2);
  });

  it('para músculo em foco prefere o mais estável, sem passar por cima do nível', () => {
    const [supino] = PADROES.peito;
    if (supino === undefined) throw new Error('sem padrão');
    const opcoes = opcoesDoPadrao(supino, porId);
    expect(ordenarOpcoes(opcoes, 2, 'tanto_faz', false)[0]?.entrada.i).toBe('f004');
    expect(ordenarOpcoes(opcoes, 2, 'tanto_faz', true)[0]?.entrada.i).toBe('f006');
  });
});

describe('divisão pelos dias (ESCOPO 4.8)', () => {
  it('2 e 3 dias: corpo inteiro; 4: Upper/Lower; 6: empurrar, puxar, pernas; 5 e 7: Upper/Lower estendido', () => {
    expect(divisaoDosDias(2)).toEqual(['corpo', 'corpo']);
    expect(divisaoDosDias(3)).toEqual(['corpo', 'corpo', 'corpo']);
    expect(divisaoDosDias(4)).toEqual(['superior', 'inferior', 'superior', 'inferior']);
    expect(divisaoDosDias(5)).toEqual(['superior', 'inferior', 'superior', 'inferior', 'superior']);
    expect(divisaoDosDias(6)).toEqual(['empurrar', 'puxar', 'pernas', 'empurrar', 'puxar', 'pernas']);
    expect(divisaoDosDias(7)).toHaveLength(7);
  });

  it('recusa menos de 2 ou mais de 7 dias', () => {
    expect(() => divisaoDosDias(1)).toThrow(RangeError);
    expect(() => divisaoDosDias(8)).toThrow(RangeError);
    expect(() => divisaoDosDias(2.5)).toThrow(RangeError);
  });

  it('nomes e dias dos treinos, segunda primeiro e domingo por último', () => {
    const plano = montarPlano(pedido({ dias_semana: [0, 4, 1, 2] }), catalogo);
    expect(plano.map((t) => [t.nome, t.dia])).toEqual([
      ['Upper A', 1],
      ['Lower A', 2],
      ['Upper B', 4],
      ['Lower B', 0],
    ]);
    expect(montarPlano(pedido({ dias_semana: [1, 3, 5] }), catalogo).map((t) => t.nome)).toEqual([
      'Corpo inteiro A',
      'Corpo inteiro B',
      'Corpo inteiro C',
    ]);
  });
});

describe('volume (MODELO-FADIGA 1 e 5) em todos os perfis de teste', () => {
  const planos = PERFIS.map((p) => ({ p, plano: montarPlano(p, catalogo) }));
  const rotulo = (p: PedidoPlano) =>
    `nível ${String(p.nivel_plano)}, ${String(p.dias_semana.length)} dias, ${p.enfases.join('+')}, ${p.equipamento}`;

  it('nenhum músculo passa de 6 séries na sessão, nenhum treino fica vazio nem repete exercício', () => {
    for (const { p, plano } of planos) {
      for (const treino of plano) {
        const series = treino.linhas.reduce((n, l) => n + l.series, 0);
        expect(series, rotulo(p)).toBeLessThanOrEqual(TETO_SERIES_SESSAO);
        expect(treino.linhas.filter((l) => LEG_PRESS.includes(l.entrada.i)).length, rotulo(p)).toBeLessThanOrEqual(1);
        expect(treino.linhas.length, rotulo(p)).toBeGreaterThan(0);
        const ids = treino.linhas.map((l) => l.entrada.i);
        expect(new Set(ids).size, rotulo(p)).toBe(ids.length);
        for (const [musculo, total] of contadoNoTreino(treino)) {
          expect(total, `${rotulo(p)}: ${musculo}`).toBeLessThanOrEqual(TETO_SESSAO_PADRAO);
        }
        for (const linha of treino.linhas) {
          expect(linha.series).toBeGreaterThanOrEqual(2);
          // Uma série a mais quando completa um foco (como principal ou secundário).
          const emFoco = [linha.entrada.m, ...linha.entrada.x].some((m) => (p.enfases as readonly string[]).includes(m));
          expect(linha.series).toBeLessThanOrEqual((p.nivel_plano === 1 ? 3 : 4) + (emFoco ? 1 : 0));
          expect(MUSCULOS_DA_SESSAO[treino.tipo]).toContain(linha.entrada.m);
        }
      }
    }
  });

  it('com 3 dias ou mais, cada grupo fica na meta: Foco 10+, Desenvolvimento 8+ (2×), Manutenção 3+', () => {
    // Em 2 dias o teto de 26 séries não deixa caber tudo (testado à parte).
    for (const { p, plano } of planos.filter(({ p }) => p.dias_semana.length > 2)) {
      const volume = volumeDoPlano(plano);
      for (const musculo of GRUPOS_MUSCULARES) {
        const prioridade = prioridadeDoPlano(musculo, p.enfases);
        // Todo exercício de lombar e de abdutores também conta para glúteos: com os
        // glúteos em foco, o teto de 6 por sessão deixa pouco lugar para eles.
        if (prioridade === 'manutencao' && p.enfases.includes('gluteos') && (musculo === 'lombar' || musculo === 'abdutores')) {
          continue;
        }
        // Os tetos podem deixar faltar uma série em algum grupo (a sugestão avisa).
        const folga = 1;
        const minimo = { foco: 10, desenvolvimento: 8, manutencao: 3 }[prioridade] - folga;
        expect(volume.get(musculo) ?? 0, `${rotulo(p)}: ${musculo}`).toBeGreaterThanOrEqual(minimo);
        if (prioridade !== 'manutencao') {
          const vezes = plano.filter((t) => (contadoNoTreino(t).get(musculo) ?? 0) > 0).length;
          expect(vezes, `${rotulo(p)}: frequência de ${musculo}`).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('nenhum músculo fica sem ao menos 2 séries na semana', () => {
    for (const { p, plano } of planos) {
      const volume = volumeDoPlano(plano);
      for (const musculo of GRUPOS_MUSCULARES) {
        expect(volume.get(musculo) ?? 0, `${rotulo(p)}: ${musculo}`).toBeGreaterThanOrEqual(RESERVA_POR_MUSCULO);
      }
    }
  });

  it('com 5 a 7 dias cada sessão tem 4 exercícios ou mais; só o iniciante em 6 dias pode pedir menos dias', () => {
    for (const { p, plano } of planos) {
      if (temTreinoCurto(plano)) expect([p.nivel_plano, p.dias_semana.length], rotulo(p)).toEqual([1, 6]);
      else if (p.dias_semana.length >= 5) {
        for (const treino of plano) expect(treino.linhas.length, rotulo(p)).toBeGreaterThanOrEqual(MIN_EXERCICIOS_POR_SESSAO);
      }
    }
    // Sem ênfase não há sessão curta.
    for (const { p, plano } of planos) {
      if (p.enfases.length === 0) expect(temTreinoCurto(plano), rotulo(p)).toBe(false);
    }
  });

  it('em 2 dias o que não cabe aparece na lista do que ficou abaixo da meta', () => {
    const plano = montarPlano(pedido({ nivel_plano: 1, dias_semana: [1, 4] }), catalogo);
    const faltas = abaixoDaMeta(plano, []);
    const volume = volumeDoPlano(plano);
    expect(faltas.length).toBeGreaterThan(0);
    for (const { musculo, series, meta } of faltas) {
      expect(series).toBe(volume.get(musculo) ?? 0);
      expect(series).toBeLessThan(meta);
    }
    for (const musculo of GRUPOS_MUSCULARES) {
      const principal = prioridadeDoPlano(musculo, []) === 'desenvolvimento';
      expect(volume.get(musculo) ?? 0, musculo).toBeGreaterThanOrEqual(principal ? 6 : 2);
    }
    expect(abaixoDaMeta(montarPlano(pedido(), catalogo), [])).toEqual([]);
  });

  it('músculo em foco tem ao menos 6 séries diretas', () => {
    for (const { p, plano } of planos) {
      // Três focos disputando o mesmo teto (coxa e glúteo) podem deixar um com 4.
      const minimo = p.enfases.length === 3 ? DIRETAS_EM_FOCO - 2 : DIRETAS_EM_FOCO;
      for (const musculo of p.enfases) {
        const diretas = plano.flatMap((t) => t.linhas).filter((l) => l.entrada.m === musculo);
        expect(diretas.reduce((n, l) => n + l.series, 0), `${rotulo(p)}: ${musculo}`).toBeGreaterThanOrEqual(minimo);
      }
    }
  });

  it('o volume direto fica contido: o que não é foco não passa muito da faixa', () => {
    for (const { p, plano } of planos) {
      const diretas = new Map<GrupoMuscular, number>();
      for (const { entrada, series } of plano.flatMap((t) => t.linhas)) {
        if (entrada.m !== 'outros') diretas.set(entrada.m, (diretas.get(entrada.m) ?? 0) + series);
      }
      for (const [musculo, total] of diretas) {
        const maximo = { foco: 12, desenvolvimento: 12, manutencao: 4 }[prioridadeDoPlano(musculo, p.enfases)];
        expect(total, `${rotulo(p)}: ${musculo}`).toBeLessThanOrEqual(maximo);
      }
    }
  });
});

describe('nível e ênfase', () => {
  const GRUPOS_PRINCIPAIS = GRUPOS_MUSCULARES.filter((m) => prioridadeDoPlano(m, []) === 'desenvolvimento');
  const seriesPrincipais = (plano: readonly TreinoPlano[]) => {
    const volume = volumeDoPlano(plano);
    return GRUPOS_PRINCIPAIS.reduce((n, m) => n + (volume.get(m) ?? 0), 0);
  };
  const estaveis = (plano: readonly TreinoPlano[]) => {
    const linhas = plano.flatMap((t) => t.linhas);
    return linhas.filter((l) => l.entrada.s === 'alta').length / linhas.length;
  };

  it('iniciante começa com menos volume nos grupos principais e exercícios mais estáveis', () => {
    const [um, dois, tres] = NIVEIS_PLANO.map((nivel_plano) => montarPlano(pedido({ nivel_plano }), catalogo));
    expect(seriesPrincipais(um ?? [])).toBeLessThan(seriesPrincipais(dois ?? []));
    expect(estaveis(um ?? [])).toBeGreaterThan(0.95);
    expect(estaveis(tres ?? [])).toBeLessThan(0.5);
  });

  it('a experiência define o nível inicial do treino', () => {
    const niveis: NivelPlano[] = (['iniciante', 'intermediario', 'avancado'] as const).map(nivelDaExperiencia);
    expect(niveis).toEqual([1, 2, 3]);
  });

  it('a ênfase ganha mais volume e abre o treino', () => {
    const sem = montarPlano(pedido(), catalogo);
    const com = montarPlano(pedido({ enfases: ['gluteos'] }), catalogo);
    expect(volumeDoPlano(com).get('gluteos') ?? 0).toBeGreaterThanOrEqual(10);
    const diretas = (plano: readonly TreinoPlano[]) =>
      plano.flatMap((t) => t.linhas).filter((l) => l.entrada.m === 'gluteos').length;
    expect(diretas(com)).toBeGreaterThan(diretas(sem));
    expect(com.filter((t) => t.tipo === 'inferior').every((t) => t.linhas[0]?.entrada.m === 'gluteos')).toBe(true);
  });

  it('a preferência de equipamento filtra o que houver', () => {
    const fracao = (equipamento: PreferenciaEquipamento) => {
      const linhas = montarPlano(pedido({ equipamento }), catalogo).flatMap((t) => t.linhas);
      return linhas.filter((l) => distanciaDoEquipamento(equipamento, l.entrada.q) === 0).length / linhas.length;
    };
    expect(fracao('maquina')).toBeGreaterThan(0.95);
    expect(fracao('livre')).toBeGreaterThan(0.8);
    expect(fracao('barra')).toBeGreaterThan(0.3);
  });

  it('é determinístico', () => {
    expect(montarPlano(pedido(), catalogo)).toEqual(montarPlano(pedido(), catalogo));
  });

  it('com um catálogo sem as opções de um músculo, segue sem ele em vez de travar', () => {
    const semPeito = catalogo.filter((e) => e.m !== 'peito');
    const plano = montarPlano(pedido(), semPeito);
    expect(plano.flatMap((t) => t.linhas).some((l) => l.entrada.m === 'peito')).toBe(false);
  });
});

describe('prioridades gravadas na tela de prioridade', () => {
  const gravada = (
    musculo: GrupoMuscular,
    nivel: DadosPrioridade['nivel'],
    extra: Partial<DadosPrioridade> = {},
  ): DadosPrioridade => ({
    musculo,
    nivel,
    meta_semanal: METAS[nivel].minimo,
    mvr: null,
    teto_sessao: TETO_SESSAO_PADRAO,
    ...extra,
  });
  const volume = (prioridades: readonly DadosPrioridade[], parcial: Partial<PedidoPlano> = {}) =>
    volumeDoPlano(montarPlano(pedido({ prioridades, ...parcial }), catalogo));
  const diretas = (musculo: GrupoMuscular, prioridades: readonly DadosPrioridade[]) =>
    montarPlano(pedido({ prioridades }), catalogo)
      .flatMap((t) => t.linhas)
      .filter((l) => l.entrada.m === musculo)
      .reduce((n, l) => n + l.series, 0);

  it('Foco gravado vale sem ser ênfase: 10 séries ou mais, 6 diretas, e abre o treino', () => {
    const prioridades = [gravada('gluteos', 'foco')];
    expect(volume(prioridades).get('gluteos') ?? 0).toBeGreaterThanOrEqual(METAS.foco.minimo);
    expect(diretas('gluteos', prioridades)).toBeGreaterThanOrEqual(DIRETAS_EM_FOCO);
    const inferior = montarPlano(pedido({ prioridades }), catalogo).filter((t) => t.tipo === 'inferior');
    expect(inferior.every((t) => t.linhas[0]?.entrada.m === 'gluteos')).toBe(true);
  });

  it('Manutenção gravada baixa a meta de um principal', () => {
    const prioridades = [gravada('quadriceps', 'manutencao')];
    expect(diretas('quadriceps', prioridades)).toBeLessThan(diretas('quadriceps', []));
    expect(diretas('quadriceps', prioridades)).toBeLessThanOrEqual(METAS.manutencao.maximo ?? 0);
    expect(volume(prioridades).get('quadriceps') ?? 0).toBeGreaterThanOrEqual(METAS.manutencao.minimo);
  });

  it('as ênfases do perfil somam ao que está gravado', () => {
    const v = volume([gravada('peito', 'foco'), gravada('costas', 'manutencao')], { enfases: ['biceps', 'costas'] });
    for (const musculo of ['peito', 'biceps', 'costas'] as const) {
      expect(v.get(musculo) ?? 0, musculo).toBeGreaterThanOrEqual(METAS.foco.minimo - 1);
    }
  });

  it('usa a meta semanal gravada e o teto por sessão do músculo', () => {
    expect(volume([gravada('peito', 'desenvolvimento', { meta_semanal: 12 })]).get('peito') ?? 0).toBeGreaterThanOrEqual(12);
    const plano = montarPlano(pedido({ prioridades: [gravada('peito', 'desenvolvimento', { teto_sessao: 4 })] }), catalogo);
    for (const treino of plano) expect(volumeDoPlano([treino]).get('peito') ?? 0).toBeLessThanOrEqual(4);
  });

  it('o que fica abaixo é medido contra a meta gravada', () => {
    const prioridades = [gravada('peito', 'desenvolvimento', { meta_semanal: 30 })];
    const plano = montarPlano(pedido({ prioridades }), catalogo);
    expect(abaixoDaMeta(plano, [], prioridades).find((f) => f.musculo === 'peito')?.meta).toBe(30);
  });

  it('muitos músculos em Foco não zeram nenhum outro nem estouram a sessão', () => {
    const prioridades = GRUPOS_MUSCULARES.map((m) => gravada(m, 'foco'));
    for (const dias_semana of [[1, 4] as const, [1, 2, 4, 5] as const]) {
      const plano = montarPlano(pedido({ prioridades, dias_semana }), catalogo);
      for (const musculo of GRUPOS_MUSCULARES) {
        expect(volumeDoPlano(plano).get(musculo) ?? 0, musculo).toBeGreaterThanOrEqual(RESERVA_POR_MUSCULO);
      }
      for (const treino of plano) {
        expect(treino.linhas.reduce((n, l) => n + l.series, 0)).toBeLessThanOrEqual(TETO_SERIES_SESSAO);
      }
    }
  });
});
