import { listarAtivos, obter } from '../../dados/repositorio';
import type { Exercicio, Sessao, Treino } from '../../dados/tipos';
import { lerRecuperacao } from '../../recuperacao/leitura';
import { seriesNoDeload } from '../../regras/fadiga';
import { idsDoPlano, treinoDeHoje } from '../../sessao/hoje';
import { sessaoEmAndamento, sessaoPendente } from '../../sessao/sessao';
import { alternativasEfetivas } from './plano';

export interface ItemTreino {
  /** Id da ligação treino × exercício (é o que "remover" exclui). */
  readonly id: string;
  readonly exercicio: Exercicio;
  /** Séries válidas planejadas (metade na semana leve). */
  readonly planejadas: number;
  /** Séries válidas feitas na sessão em andamento (0 sem sessão), contando a alternativa. */
  readonly feitas: number;
  readonly repsMin: number | null;
  readonly repsMax: number | null;
  readonly descansoS: number | null;
  readonly observacao: string | null;
  /** O que pode ser feito no lugar, ou null. */
  readonly alternativa: Exercicio | null;
}

export interface DadosTreino {
  /** null se o treino não existe (ou foi excluído). */
  readonly treino: Treino | null;
  readonly itens: readonly ItemTreino[];
  readonly sessao: Sessao | null;
  /** Sessão vencida com séries, sem finalizar (só quando não há outra em andamento). */
  readonly pendente: Sessao | null;
  /** Séries registradas na sessão, de qualquer tipo. */
  readonly seriesNaSessao: number;
  readonly ehHoje: boolean;
}

/** Um exercício está concluído quando as válidas feitas chegam às planejadas (e há plano). */
export function concluido(item: Pick<ItemTreino, 'planejadas' | 'feitas'>): boolean {
  return item.planejadas > 0 && item.feitas >= item.planejadas;
}

/** `incluirPendente` (tela de finalizar): sem sessão em andamento, usa a que ficou sem finalizar. */
export async function lerTreino(
  db: IDBDatabase,
  treinoId: string,
  agora: Date,
  incluirPendente = false,
): Promise<DadosTreino> {
  const treino = await obter(db, 'treino', treinoId);
  if (treino === undefined || treino.excluido) {
    return { treino: null, itens: [], sessao: null, pendente: null, seriesNaSessao: 0, ehHoje: false };
  }

  const [ligacoes, exercicios, treinos, emAndamento, doPlano] = await Promise.all([
    listarAtivos(db, 'treino_exercicio'),
    listarAtivos(db, 'exercicio'),
    listarAtivos(db, 'treino'),
    sessaoEmAndamento(db, treinoId, agora),
    idsDoPlano(db),
  ]);
  const pendente = emAndamento === null ? await sessaoPendente(db, treinoId, agora) : null;
  const sessao = emAndamento ?? (incluirPendente ? pendente : null);
  const series = sessao === null ? [] : (await listarAtivos(db, 'serie')).filter((s) => s.sessao_id === sessao.id);
  const exercicioPorId = new Map(exercicios.map((e) => [e.id, e]));
  const historico = sessao === null ? null : (await lerRecuperacao(db)).historico;
  const semanaLeve = historico?.sessoes.find((s) => s.id === sessao?.id)?.em_deload === true;

  const itens: ItemTreino[] = [];
  const ordenadas = ligacoes
    .filter((l) => l.treino_id === treinoId)
    .sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id));
  const alternativas = alternativasEfetivas(ordenadas);
  for (const ligacao of ordenadas) {
    const exercicio = exercicioPorId.get(ligacao.exercicio_id);
    if (exercicio === undefined) continue; // exercício excluído: some da lista
    const alternativa = exercicioPorId.get(alternativas.get(ligacao.id) ?? '') ?? null;
    itens.push({
      id: ligacao.id,
      exercicio,
      planejadas: semanaLeve ? seriesNoDeload(ligacao.series_planejadas) : ligacao.series_planejadas,
      feitas: series.filter(
        (s) => s.tipo === 'valida' && (s.exercicio_id === exercicio.id || s.exercicio_id === alternativa?.id),
      ).length,
      repsMin: ligacao.reps_min,
      repsMax: ligacao.reps_max,
      descansoS: ligacao.descanso_s,
      observacao: ligacao.observacao,
      alternativa,
    });
  }
  const ehHoje = treinoDeHoje(treinos, agora, doPlano)?.id === treinoId;
  return { treino, itens, sessao, pendente, seriesNaSessao: series.length, ehHoje };
}
