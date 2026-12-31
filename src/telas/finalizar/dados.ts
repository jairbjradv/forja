import { GRUPOS_MUSCULARES, type GrupoMuscular, type Nota, type Sessao } from '../../dados/tipos';
import { lerRecuperacao } from '../../recuperacao/leitura';
import { musculosPorSessao } from '../../recuperacao/treinados';
import { sugerirEnergia } from '../../regras';
import { lerTreino, type DadosTreino } from '../treino/dados';

export interface DadosFinalizar {
  readonly treino: DadosTreino['treino'];
  /** Em andamento ou vencida sem finalizar; null = não há o que finalizar. */
  readonly sessao: Sessao | null;
  /** A sessão venceu e ficou sem finalizar. */
  readonly atrasada: boolean;
  /** Sem série nenhuma só dá para descartar. */
  readonly vazia: boolean;
  readonly feitas: number;
  readonly planejadas: number;
  /** Músculos principais treinados hoje (para a dor muscular). */
  readonly musculos: readonly GrupoMuscular[];
  readonly energiaSugerida: Nota | null;
}

export async function lerFinalizar(db: IDBDatabase, treinoId: string, agora: Date): Promise<DadosFinalizar> {
  const { treino, sessao, pendente, seriesNaSessao, itens } = await lerTreino(db, treinoId, agora, true);
  const resumo = {
    treino,
    sessao,
    atrasada: pendente !== null,
    vazia: seriesNaSessao === 0,
    feitas: itens.reduce((soma, i) => soma + i.feitas, 0),
    planejadas: itens.reduce((soma, i) => soma + i.planejadas, 0),
  };
  if (sessao === null) return { ...resumo, musculos: [], energiaSugerida: null };

  const { historico, sessao: sessoes, serie: series, exercicio: exercicios } = await lerRecuperacao(db);
  const treinados = musculosPorSessao(series, exercicios).get(sessao.id);
  return {
    ...resumo,
    musculos: GRUPOS_MUSCULARES.filter((m) => treinados?.has(m) === true),
    energiaSugerida: sugerirEnergia({
      sessao_atual: sessao,
      sessoes,
      series,
      ignorar: new Set(historico?.sessoes.filter((s) => s.em_deload).map((s) => s.id)),
    }),
  };
}
