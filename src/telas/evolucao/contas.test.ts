import { describe, expect, it } from 'vitest';
import type { Exercicio, Medida, Serie, Sessao } from '../../dados/tipos';
import { amostra, id, primeiro } from '../../test/dados';
import {
  MEDIDA,
  PESO,
  chaveDoTipo,
  conferirCampos,
  conferirTipo,
  erroDaData,
  evolucaoPorExercicio,
  formatarData,
  formatarNumero,
  lerNumero,
  porData,
  tiposDeMedida,
} from './contas';

const base = amostra();
const exercicioBase: Exercicio = primeiro(base.exercicio);
const sessaoBase: Sessao = primeiro(base.sessao);
const serieBase: Serie = primeiro(base.serie);

const exercicio = (n: number, mudancas: Partial<Exercicio> = {}): Exercicio => ({ ...exercicioBase, id: id(n), ...mudancas });
const sessao = (n: number, inicio: string, mudancas: Partial<Sessao> = {}): Sessao => ({
  ...sessaoBase,
  id: id(n),
  inicio,
  fim: null,
  ...mudancas,
});
let proximo = 1000;
const serie = (sessaoId: number, exercicioId: number, peso_kg: number, reps: number, mudancas: Partial<Serie> = {}): Serie => ({
  ...serieBase,
  id: id((proximo += 1)),
  sessao_id: id(sessaoId),
  exercicio_id: id(exercicioId),
  peso_kg,
  reps,
  ...mudancas,
});

describe('evolucaoPorExercicio', () => {
  const exercicios = [exercicio(1, { nome: 'Supino' }), exercicio(2, { nome: 'Agachamento' })];
  const sessoes = [sessao(11, '2026-12-08T13:00:00.000Z'), sessao(10, '2026-12-01T13:00:00.000Z')];

  it('soma o volume e pega a carga máxima só das séries válidas de cada treino, do mais antigo ao mais novo', () => {
    const series = [
      serie(10, 1, 40, 12, { tipo: 'aquecimento' }),
      serie(10, 1, 90, 1, { tipo: 'preparo' }),
      serie(10, 1, 60, 10),
      serie(10, 1, 70, 6),
      serie(10, 1, 70, 8),
      serie(11, 1, 75, 5),
    ];
    const [supino, ...resto] = evolucaoPorExercicio(exercicios, sessoes, series);
    expect(resto).toHaveLength(0);
    expect(supino?.exercicio.nome).toBe('Supino');
    expect(supino?.treinos).toEqual([
      {
        sessaoId: id(10),
        inicio: '2026-12-01T13:00:00.000Z',
        data: '2026-12-01',
        cargaMaxima: 70,
        repsNaCargaMaxima: 8,
        volume: 60 * 10 + 70 * 6 + 70 * 8,
        series: 3,
      },
      {
        sessaoId: id(11),
        inicio: '2026-12-08T13:00:00.000Z',
        data: '2026-12-08',
        cargaMaxima: 75,
        repsNaCargaMaxima: 5,
        volume: 375,
        series: 1,
      },
    ]);
    expect(supino?.recordeCarga.cargaMaxima).toBe(75);
    expect(supino?.recordeVolume.volume).toBe(1580);
  });

  it('ignora séries excluídas, sem repetições, de sessão excluída ou inexistente e de exercício inexistente', () => {
    const series = [
      serie(10, 1, 100, 5, { excluido: true }),
      serie(10, 1, 100, 0),
      serie(12, 1, 100, 5),
      serie(99, 1, 100, 5),
      serie(10, 99, 100, 5),
    ];
    const comExcluida = [...sessoes, sessao(12, '2026-12-05T13:00:00.000Z', { excluido: true })];
    expect(evolucaoPorExercicio(exercicios, comExcluida, series)).toEqual([]);
  });

  it('usa a data local do começo do treino (23h em São Paulo ainda é o mesmo dia)', () => {
    const [ev] = evolucaoPorExercicio(exercicios, [sessao(10, '2026-12-02T02:00:00.000Z')], [serie(10, 1, 50, 5)]);
    expect(ev?.treinos[0]?.data).toBe('2026-12-01');
  });

  it('ordena pelo treino mais recente e, no empate, pelo nome; excluído continua no histórico', () => {
    const lista = [exercicio(1, { nome: 'Supino' }), exercicio(2, { nome: 'Agachamento', excluido: true }), exercicio(3, { nome: 'Remada' })];
    const series = [serie(10, 1, 50, 5), serie(11, 2, 80, 5), serie(11, 3, 40, 5)];
    expect(evolucaoPorExercicio(lista, sessoes, series).map((e) => e.exercicio.nome)).toEqual(['Agachamento', 'Remada', 'Supino']);
  });

  it('recorde repetido fica com a primeira vez, e o volume não sobra casa decimal', () => {
    const series = [serie(10, 1, 0.1, 1), serie(10, 1, 0.2, 1), serie(11, 1, 0.2, 1), serie(11, 1, 0.1, 1)];
    const [ev] = evolucaoPorExercicio(exercicios, sessoes, series);
    expect(ev?.treinos.map((t) => t.volume)).toEqual([0.3, 0.3]);
    expect(ev?.recordeCarga.data).toBe('2026-12-01');
    expect(ev?.recordeVolume.data).toBe('2026-12-01');
  });

  it('no empate de carga, o recorde é o de mais repetições', () => {
    const [ev] = evolucaoPorExercicio(exercicios, sessoes, [serie(10, 1, 60, 5), serie(11, 1, 60, 8)]);
    expect(ev?.recordeCarga).toMatchObject({ data: '2026-12-08', repsNaCargaMaxima: 8 });
  });

  it('só com 0 kg (peso do corpo) fica marcado sem carga, e o recorde é o de repetições', () => {
    const [ev] = evolucaoPorExercicio(exercicios, sessoes, [serie(10, 1, 0, 12), serie(11, 1, 0, 15), serie(11, 1, 0, 9)]);
    expect(ev?.semCarga).toBe(true);
    expect(ev?.recordeCarga).toMatchObject({ data: '2026-12-08', repsNaCargaMaxima: 15 });
  });

  it('com alguma carga no histórico não é "sem carga"', () => {
    const [ev] = evolucaoPorExercicio(exercicios, sessoes, [serie(10, 1, 0, 12), serie(11, 1, 5, 8)]);
    expect(ev?.semCarga).toBe(false);
  });
});

describe('lerNumero', () => {
  it.each([
    ['82,5', 82.5],
    ['82.5', 82.5],
    [' 82 ', 82],
    ['0,25', 0.25],
  ])('lê "%s"', (texto, esperado) => {
    expect(lerNumero(texto)).toBe(esperado);
  });

  it.each(['', '  ', 'abc', '-3', '1,234', '1.000,5', '8e2', '82,', ',5', 'Infinity'])('recusa "%s"', (texto) => {
    expect(lerNumero(texto)).toBeNull();
  });
});

describe('erroDaData', () => {
  it('aceita hoje e datas passadas desde 2000', () => {
    expect(erroDaData('2026-12-14', '2026-12-14')).toBeNull();
    expect(erroDaData('2000-01-01', '2026-12-14')).toBeNull();
    expect(erroDaData('2024-02-29', '2026-12-14')).toBeNull();
  });

  it('explica o que está errado', () => {
    expect(erroDaData('', '2026-12-14')).toBe('Escolha a data.');
    expect(erroDaData('14/12/2026', '2026-12-14')).toBe('Data inválida.');
    expect(erroDaData('2026-02-30', '2026-12-14')).toBe('Data inválida.');
    expect(erroDaData('2026-12-15', '2026-12-14')).toBe('A data não pode ser no futuro.');
    expect(erroDaData('1999-12-31', '2026-12-14')).toBe('Use uma data de 2000 em diante.');
  });
});

describe('tipos de medida', () => {
  const medida = (n: number, tipo: string, data: string, valor: number): Medida => ({
    id: id(n),
    atualizado_em: '2026-12-01T10:00:00.000Z',
    excluido: false,
    data,
    tipo,
    valor,
  });

  it('agrupa sem diferenciar caixa, acento e espaços, com o nome do registro mais recente', () => {
    const medidas = [
      medida(1, 'braco  direito', '2026-11-01', 34),
      medida(2, 'Braço direito', '2026-12-01', 35),
      medida(3, 'cintura', '2026-10-01', 90),
    ];
    expect(chaveDoTipo('  BRAÇO   Direito ')).toBe(chaveDoTipo('braco direito'));
    expect(tiposDeMedida(medidas)).toEqual([
      { chave: 'braco direito', rotulo: 'Braço direito' },
      { chave: 'cintura', rotulo: 'Cintura' },
    ]);
  });

  it('confere o nome do tipo: tira espaços sobrando e recusa vazio, longo e caracteres invisíveis', () => {
    expect(conferirTipo('  Coxa   direita ')).toEqual({ tipo: 'Coxa direita' });
    expect(conferirTipo('   ')).toEqual({ erro: 'Digite o nome da medida.' });
    expect(conferirTipo('x'.repeat(41))).toEqual({ erro: 'O nome da medida pode ter até 40 caracteres.' });
    expect(conferirTipo('Cin‮tura')).toEqual({ erro: 'O nome tem caracteres que não podem ser usados.' });
  });
});

describe('ordem e formatação', () => {
  it('ordena por data sem mexer na lista original', () => {
    const lista = [
      { id: 'b', data: '2026-12-02', atualizado_em: '2' },
      { id: 'c', data: '2026-12-01', atualizado_em: '1' },
      { id: 'a', data: '2026-12-02', atualizado_em: '1' },
    ];
    expect(porData(lista).map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(lista[0]?.id).toBe('b');
  });

  it('formata data e número em português sem depender do fuso', () => {
    expect(formatarData('2026-12-01')).toBe('01/12/2026');
    expect(formatarNumero(82.5)).toBe('82,5');
    expect(formatarNumero(12345)).toBe('12.345');
    expect(formatarNumero(0.30000000000000004)).toBe('0,3');
  });
});

describe('conferirCampos', () => {
  const hoje = '2026-12-14';

  it('devolve os dados prontos quando está tudo certo', () => {
    expect(conferirCampos({ data: hoje, valor: ' 82,5 ', tipo: null }, PESO, hoje)).toEqual({
      dados: { data: hoje, valor: 82.5, tipo: null },
    });
    expect(conferirCampos({ data: hoje, valor: '85', tipo: ' Cintura ' }, MEDIDA, hoje)).toEqual({
      dados: { data: hoje, valor: 85, tipo: 'Cintura' },
    });
  });

  it('diz qual campo está errado', () => {
    expect(conferirCampos({ data: hoje, valor: '19', tipo: null }, PESO, hoje)).toEqual({
      campo: 'valor',
      erro: 'Digite o peso em kg, de 20 a 400 (ex.: 82,5).',
    });
    expect(conferirCampos({ data: hoje, valor: '0', tipo: 'Cintura' }, MEDIDA, hoje)).toEqual({
      campo: 'valor',
      erro: 'Digite a medida em cm, de 0,1 a 1.000 (ex.: 82,5).',
    });
    expect(conferirCampos({ data: '2027-01-01', valor: '80', tipo: null }, PESO, hoje)).toEqual({
      campo: 'data',
      erro: 'A data não pode ser no futuro.',
    });
    expect(conferirCampos({ data: hoje, valor: '80', tipo: ' ' }, MEDIDA, hoje)).toEqual({
      campo: 'tipo',
      erro: 'Digite o nome da medida.',
    });
  });
});
