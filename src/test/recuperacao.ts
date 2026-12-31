// Ajudantes SÓ dos testes de recuperação e volume: sessões já feitas, com respostas.
import { finalizarSessao, iniciarSessao, type RespostasFinais } from '../sessao/sessao';
import { registrar, UPPER_A } from './sessaoExercicio';

export const SEM_RESPOSTAS: RespostasFinais = {
  energia: null,
  sono: null,
  dor_articular: null,
  so_cansaco: null,
  dores: [],
};

/** Meio-dia (São Paulo) do dia de dezembro de 2026; 14 é segunda. Dia ≤ 0 cai em novembro. */
export const dia = (n: number): Date => new Date(Date.UTC(2026, 11, n, 15));

interface Feita {
  readonly em: Date;
  readonly series?: number;
  readonly peso?: number;
  readonly reps?: number;
  readonly respostas?: Partial<RespostasFinais>;
}

/** Sessão encerrada no Upper A com `series` válidas iguais (RIR 2) do exercício. */
export async function sessaoFeita(
  banco: IDBDatabase,
  exercicioId: string,
  { em, series = 1, peso = 50, reps = 10, respostas }: Feita,
) {
  const sessao = await iniciarSessao(banco, { treinoId: UPPER_A, energia: null, reduzir_5: false, pulou_checkin: true }, em);
  for (let i = 0; i < series; i += 1) {
    await registrar(banco, sessao.id, exercicioId, { peso, reps, em: new Date(em.getTime() + (i + 1) * 60_000) });
  }
  return finalizarSessao(banco, sessao.id, new Date(em.getTime() + 3_600_000), { ...SEM_RESPOSTAS, ...respostas });
}
