import { describe, expect, it } from 'vitest';
import { atualizar, listarAtivos } from '../dados/repositorio';
import type { DiaSemana, Treino } from '../dados/tipos';
import { idTreinoSemente, semearTreinos } from '../semente/treinos';
import { AGORA, bancoDeTeste, id } from '../test/dados';
import { ordenarTreinos, proximoTreino, treinoDaAba, treinoDeHoje } from './hoje';
import { finalizarSessao, iniciarSessao } from './sessao';

const treino = (n: number, nome: string, dias: DiaSemana[]): Treino => ({
  id: id(n),
  atualizado_em: AGORA.toISOString(),
  excluido: false,
  nome,
  dias_semana: dias,
  observacao: null,
});

// Datas locais (TZ America/Sao_Paulo): 14/12/2026 é segunda; 12/12 é sábado; 13/12 é domingo.
const segunda = new Date(2026, 11, 14, 12);
const sabado = new Date(2026, 11, 12, 12);
const domingo = new Date(2026, 11, 13, 12);

const semana = [
  treino(1, 'Lower B', [5]),
  treino(2, 'Upper A', [1]),
  treino(3, 'Lower A', [2]),
  treino(4, 'Upper B', [4]),
];

describe('ordenarTreinos', () => {
  it('ordena pelo primeiro dia da semana (segunda primeiro), sem dia por último, depois pelo nome', () => {
    const lista = [
      treino(1, 'Livre', []),
      treino(2, 'Domingo', [0]),
      treino(3, 'Quarta', [3]),
      treino(4, 'B', [1, 5]),
      treino(5, 'A', [1]),
    ];
    expect(ordenarTreinos(lista).map((t) => t.nome)).toEqual(['A', 'B', 'Quarta', 'Domingo', 'Livre']);
  });

  it('não altera a lista original', () => {
    const copia = [...semana];
    ordenarTreinos(semana);
    expect(semana).toEqual(copia);
  });
});

describe('treinoDeHoje e proximoTreino', () => {
  it('acha o treino do dia local', () => {
    expect(treinoDeHoje(semana, segunda)?.nome).toBe('Upper A');
  });

  it('em dia de descanso não há treino de hoje, e o próximo é o da segunda', () => {
    expect(treinoDeHoje(semana, sabado)).toBeUndefined();
    const proximo = proximoTreino(semana, sabado);
    expect(proximo?.treino.nome).toBe('Upper A');
    expect(proximo?.emDias).toBe(2);
    expect(proximo?.diaSemana).toBe(1);
  });

  it('o próximo treino pode ser amanhã e passa de domingo para segunda', () => {
    expect(proximoTreino(semana, domingo)?.emDias).toBe(1);
    expect(proximoTreino(semana, segunda)?.treino.nome).toBe('Lower A');
  });

  it('com um único treino semanal, o próximo é daqui a 7 dias', () => {
    expect(proximoTreino([treino(1, 'Só', [1])], segunda)?.emDias).toBe(7);
  });

  it('sem treinos com dia marcado não há próximo', () => {
    expect(proximoTreino([treino(1, 'Livre', [])], segunda)).toBeUndefined();
    expect(proximoTreino([], segunda)).toBeUndefined();
  });
});

describe('treinoDaAba', () => {
  it('sem treinos devolve null', async () => {
    expect(await treinoDaAba(await bancoDeTeste(), segunda)).toBeNull();
  });

  it('prefere o treino de hoje; em dia de descanso, o próximo', async () => {
    const db = await bancoDeTeste();
    await semearTreinos(db, AGORA);
    expect(await treinoDaAba(db, segunda)).toBe(idTreinoSemente(0));
    expect(await treinoDaAba(db, sabado)).toBe(idTreinoSemente(0));
    expect(await treinoDaAba(db, new Date(2026, 11, 15, 12))).toBe(idTreinoSemente(1));
  });

  it('prefere o treino em andamento, mesmo de outro dia', async () => {
    const db = await bancoDeTeste();
    await semearTreinos(db, AGORA);
    const sessao = await iniciarSessao(
      db,
      { treinoId: idTreinoSemente(2), energia: null, reduzir_5: false, pulou_checkin: true },
      segunda,
    );
    expect(await treinoDaAba(db, segunda)).toBe(idTreinoSemente(2));
    await finalizarSessao(db, sessao.id, segunda);
    expect(await treinoDaAba(db, segunda)).toBe(idTreinoSemente(0));
  });

  it('sem treino com dia marcado cai no primeiro da lista', async () => {
    const db = await bancoDeTeste();
    await semearTreinos(db, AGORA);
    for (const t of await listarAtivos(db, 'treino')) await atualizar(db, 'treino', t.id, { dias_semana: [], observacao: null }, AGORA);
    expect(await treinoDaAba(db, segunda)).not.toBeNull();
  });
});

describe('treinos do plano montado', () => {
  // "Upper B" antigo e o do plano caem na segunda: sem o plano venceria "A antigo" pelo nome.
  const lista = [treino(1, 'A antigo', [1, 2]), treino(2, 'Corpo inteiro A', [1]), treino(3, 'Corpo inteiro B', [2])];
  const plano = [id(2), id(3)];

  it('vêm antes dos outros no mesmo dia, hoje e nos próximos', () => {
    expect(treinoDeHoje(lista, segunda)?.nome).toBe('A antigo');
    expect(treinoDeHoje(lista, segunda, plano)?.nome).toBe('Corpo inteiro A');
    expect(proximoTreino(lista, segunda, plano)?.treino.nome).toBe('Corpo inteiro B');
  });

  it('o treino antigo continua valendo nos dias em que o plano não tem treino', () => {
    expect(treinoDeHoje([...lista, treino(4, 'Antigo de sábado', [6])], sabado, plano)?.nome).toBe('Antigo de sábado');
  });
});
