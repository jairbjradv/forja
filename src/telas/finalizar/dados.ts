import { GRUPOS_MUSCULARES, type GrupoMuscular, type Nota, type Sessao } from '../../dados/tipos';
import { lerRecuperacao } from '../../recuperacao/leitura';
import { sugerirEnergia } from '../../regras';
import { lerTreino, type DadosTreino } from '../treino/dados';

export interface DadosFinalizar {
  readonly treino: DadosTreino['treino'];
  /** null = não há treino em andamento. */
  readonly sessao: Sessao | null;
  readonly feitas: number;
  readonly planejadas: number;
  /** Músculos principais treinados hoje (para a dor muscular). */
  readonly musculos: readonly GrupoMuscular[];
  readonly energiaSugerida: Nota | null;
}

export async function lerFinalizar(db: IDBDatabase, treinoId: string, agora: Date): Promise<DadosFinalizar> {
  const { treino, sessao, itens } = await lerTreino(db, treinoId, agora);
  const resumo = {
    treino,
    sessao,
    feitas: itens.reduce((soma, i) => soma + i.feitas, 0),
    planejadas: itens.reduce((soma, i) => soma + i.planejadas, 0),
  };
  if (sessao === null) return { ...resumo, musculos: [], energiaSugerida: null };

  const { historico, sessao: sessoes, serie: series, exercicio: exercicios } = await lerRecuperacao(db);
  const feitos = new Set(
    series
      .filter((s) => s.sessao_id === sessao.id && !s.excluido && s.tipo !== 'aquecimento' && s.reps > 0)
      .map((s) => s.exercicio_id),
  );
  const treinados = new Set(exercicios.filter((e) => feitos.has(e.id)).flatMap((e) => e.musculos_principais));
  return {
    ...resumo,
    musculos: GRUPOS_MUSCULARES.filter((m) => treinados.has(m)),
    energiaSugerida: sugerirEnergia({
      sessao_atual: sessao,
      sessoes,
      series,
      ignorar: new Set(historico?.sessoes.filter((s) => s.em_deload).map((s) => s.id)),
    }),
  };
}
