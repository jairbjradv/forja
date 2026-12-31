import { describe, expect, it } from 'vitest';
import { historico, ms, prioridade, vezes } from './montagem.fixture';
import { METAS, avisarFocoDemais, dadosParaNivel, prioridadeDe, situacaoDaMeta } from './prioridade';
import { ehPrimeiroTreinoDaSemana, inicioDaSemana, painelSemanal } from './semana';

const peito = (inicio: number, n = 1) => ({ inicio, series: vezes(n, 'crucifixo', 20, 10, 1) });

describe('painel semanal (seção 4)', () => {
  it('9 séries úteis, 2× na semana, 0 dia sem estímulo', () => {
    const h = historico([peito(ms(2), 5), peito(ms(5), 4)]);
    expect(painelSemanal(h, prioridade('peito'), ms(6))).toEqual({
      musculo: 'peito', series_uteis: 9, frequencia: 2, dias_sem_estimulo: 0, dias_sem_estimulo_agora: 0,
      situacao: 'na_meta', frequencia_ok: true, avisar_sem_estimulo: false,
    });
  });
  it('um dia sem estímulo só depois de 72 h + 24 h da última útil', () => {
    const h = historico([peito(ms(2))]); // última útil 18:01
    const dias = (d: number, min: number) => painelSemanal(h, prioridade('peito'), ms(d, 18, min)).dias_sem_estimulo_agora;
    expect(dias(5, 1)).toBe(0);
    expect(dias(6, 0)).toBe(0);
    expect(dias(6, 1)).toBe(1);
    expect(dias(8, 1)).toBe(3);
  });
  it('soma os dias perdidos no meio da semana mesmo se já voltou a treinar', () => {
    const h = historico([peito(ms(2)), peito(ms(8, 17))]);
    const p = painelSemanal(h, prioridade('peito'), ms(8, 20));
    expect(p).toMatchObject({ dias_sem_estimulo: 2, dias_sem_estimulo_agora: 0, avisar_sem_estimulo: false });
  });
  it('no máximo 7 dias na semana; sem registro nenhum → null', () => {
    const h = historico([peito(ms(2))]);
    expect(painelSemanal(h, prioridade('peito'), ms(30))).toMatchObject({ dias_sem_estimulo: 7, frequencia: 0, series_uteis: 0, situacao: 'abaixo' });
    expect(painelSemanal(h, prioridade('costas'), ms(30))).toMatchObject({
      dias_sem_estimulo: null, dias_sem_estimulo_agora: null, avisar_sem_estimulo: false,
    });
  });
  it('aviso só em Foco e Desenvolvimento', () => {
    const h = historico([peito(ms(2))]);
    expect(painelSemanal(h, prioridade('peito', { nivel: 'foco' }), ms(7)).avisar_sem_estimulo).toBe(true);
    expect(painelSemanal(h, prioridade('peito', { nivel: 'manutencao' }), ms(7)).avisar_sem_estimulo).toBe(false);
  });
  it('sessão só com série longe da falha não conta frequência nem reinicia a janela', () => {
    const h = historico([peito(ms(2)), { inicio: ms(5), series: vezes(3, 'crucifixo', 10, 10, 4) }]);
    expect(painelSemanal(h, prioridade('peito'), ms(6, 19))).toMatchObject({ frequencia: 1, dias_sem_estimulo_agora: 1 });
  });
});

describe('semana do calendário', () => {
  it('começa na segunda, 00:00 local', () => {
    for (const d of [2, 5, 8]) expect(inicioDaSemana(ms(d, 12))).toBe(ms(2, 0));
    expect(inicioDaSemana(ms(9, 0))).toBe(ms(9, 0));
  });
  it('primeiro treino da semana, ignorando sessão aberta sem série', () => {
    const h = historico([peito(ms(8)), { inicio: ms(9), series: [] }, peito(ms(10)), peito(ms(11))]);
    expect(['s1', 's2', 's3', 's4', 'x'].map((id) => ehPrimeiroTreinoDaSemana(h, id))).toEqual([true, true, true, false, false]);
  });
});

describe('prioridade e metas (seção 5)', () => {
  it('metas por nível', () => {
    expect(METAS).toEqual({
      manutencao: { minimo: 3, maximo: 4, frequencia: 1 },
      desenvolvimento: { minimo: 8, maximo: 12, frequencia: 2 },
      foco: { minimo: 10, maximo: null, frequencia: 2 },
    });
  });
  it('sem registro: Desenvolvimento, meta 8, teto 6', () => {
    const padrao = { musculo: 'peito', nivel: 'desenvolvimento', meta_semanal: 8, mvr: null, teto_sessao: 6 };
    expect(prioridadeDe('peito', [])).toEqual(padrao);
    expect(prioridadeDe('peito', [prioridade('peito', { nivel: 'foco', excluido: true })])).toEqual(padrao);
    expect(prioridadeDe('peito', [prioridade('costas'), prioridade('peito', { nivel: 'foco' })]).nivel).toBe('foco');
  });
  it('mudar de nível troca a meta e guarda MVR e teto', () => {
    const p = prioridade('peito', { meta_semanal: 12, mvr: 11, teto_sessao: 5 });
    expect(dadosParaNivel(p, 'foco')).toEqual({ musculo: 'peito', nivel: 'foco', meta_semanal: 10, mvr: 11, teto_sessao: 5 });
    expect(dadosParaNivel(p, 'desenvolvimento').meta_semanal).toBe(12);
  });
  it.each([
    ['manutencao', 3, null, 2.5, 'abaixo'],
    ['manutencao', 3, null, 4, 'na_meta'],
    ['manutencao', 3, null, 4.5, 'acima'],
    ['desenvolvimento', 8, null, 12, 'na_meta'],
    ['desenvolvimento', 8, null, 13, 'acima'],
    ['foco', 10, null, 25, 'na_meta'],
    ['foco', 10, 14, 15, 'acima'],
    ['foco', 15, 14, 15, 'na_meta'],
  ] as const)('%s, meta %s, MVR %s, %s séries → %s', (nivel, meta_semanal, mvr, series, esperado) => {
    expect(situacaoDaMeta(prioridade('peito', { nivel, meta_semanal, mvr }), series)).toBe(esperado);
  });
  it('avisa com mais de 3 grupos em Foco', () => {
    const foco = (['peito', 'costas', 'biceps', 'triceps'] as const).map((m) => prioridade(m, { nivel: 'foco' }));
    expect(avisarFocoDemais(foco)).toBe(true);
    expect(avisarFocoDemais(foco.slice(1))).toBe(false);
    expect(avisarFocoDemais(foco.map((p, i) => ({ ...p, excluido: i === 0 })))).toBe(false);
  });
});
