/**
 * "Treino de hoje": o treino cujo `dias_semana` inclui o dia local. Sem nenhum,
 * é dia de descanso e vale o próximo treino da semana. No mesmo dia, os treinos do
 * plano montado (`perfil.treinos_do_plano`) vêm antes dos outros.
 */
import { ID_PERFIL } from '../dados/esquema';
import { listarAtivos, obter } from '../dados/repositorio';
import type { DiaSemana, Treino } from '../dados/tipos';
import { sessaoEmAndamento } from './sessao';

/** Posição do dia na semana que começa na segunda (seg = 0 ... dom = 6). */
const posicaoNaSemana = (dia: DiaSemana): number => (dia + 6) % 7;

/**
 * Ordem das listas: pelo primeiro dia da semana do treino (segunda primeiro),
 * treinos sem dia por último, depois pelo nome.
 */
export function ordenarTreinos(treinos: readonly Treino[]): Treino[] {
  const chave = (t: Treino): number =>
    t.dias_semana.length === 0 ? 99 : Math.min(...t.dias_semana.map(posicaoNaSemana));
  return [...treinos].sort(
    (a, b) => chave(a) - chave(b) || a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id),
  );
}

/** Os ids dos treinos do plano montado; vazio se não há perfil. */
export async function idsDoPlano(db: IDBDatabase): Promise<readonly string[]> {
  const perfil = await obter(db, 'perfil', ID_PERFIL);
  return perfil === undefined || perfil.excluido ? [] : perfil.treinos_do_plano;
}

/** A ordem das listas, com os treinos do plano na frente. */
function porPreferencia(treinos: readonly Treino[], doPlano: readonly string[]): Treino[] {
  const fora = (t: Treino): number => (doPlano.includes(t.id) ? 0 : 1);
  return ordenarTreinos(treinos).sort((a, b) => fora(a) - fora(b));
}

/** O treino do dia local de `agora` (o do plano, depois o primeiro, se houver mais de um). */
export function treinoDeHoje(treinos: readonly Treino[], agora: Date, doPlano: readonly string[] = []): Treino | undefined {
  const hoje = agora.getDay() as DiaSemana;
  return porPreferencia(treinos, doPlano).find((t) => t.dias_semana.includes(hoje));
}

export interface ProximoTreino {
  readonly treino: Treino;
  readonly diaSemana: DiaSemana;
  /** Dias até ele (1 = amanhã). */
  readonly emDias: number;
}

/** O próximo treino depois de hoje (até 7 dias à frente). */
export function proximoTreino(
  treinos: readonly Treino[],
  agora: Date,
  doPlano: readonly string[] = [],
): ProximoTreino | undefined {
  const ordenados = porPreferencia(treinos, doPlano);
  for (let emDias = 1; emDias <= 7; emDias++) {
    const diaSemana = ((agora.getDay() + emDias) % 7) as DiaSemana;
    const treino = ordenados.find((t) => t.dias_semana.includes(diaSemana));
    if (treino !== undefined) return { treino, diaSemana, emDias };
  }
  return undefined;
}

/**
 * Para onde a aba "Treino" leva: o treino em andamento; senão o de hoje; senão
 * o próximo; senão o primeiro da lista. null se não houver treino.
 */
export async function treinoDaAba(db: IDBDatabase, agora: Date): Promise<string | null> {
  const treinos = await listarAtivos(db, 'treino');
  const aberta = await sessaoEmAndamento(db, undefined, agora);
  if (aberta !== null && treinos.some((t) => t.id === aberta.treino_id)) return aberta.treino_id;
  const doPlano = await idsDoPlano(db);
  const alvo =
    treinoDeHoje(treinos, agora, doPlano) ??
    proximoTreino(treinos, agora, doPlano)?.treino ??
    porPreferencia(treinos, doPlano)[0];
  return alvo?.id ?? null;
}
