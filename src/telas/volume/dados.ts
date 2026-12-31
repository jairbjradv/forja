/** Volume semanal PLANEJADO: séries válidas por grupo muscular, somando os treinos da semana. */
import { listarAtivos } from '../../dados/repositorio';
import { GRUPOS_MUSCULARES, type Exercicio, type GrupoMuscular, type Treino, type TreinoExercicio } from '../../dados/tipos';

export interface VolumeDoMusculo {
  readonly musculo: GrupoMuscular;
  /** Séries em que o músculo é principal. */
  readonly diretas: number;
  /** Diretas mais metade das séries em que é secundário (MODELO-FADIGA, seção 1). */
  readonly total: number;
}

export interface Volume {
  readonly musculos: readonly VolumeDoMusculo[];
  /** Há treino com exercícios sem dia marcado (contado uma vez por semana). */
  readonly semDia: boolean;
}

export function volumeSemanal(
  treinos: readonly Treino[],
  ligacoes: readonly TreinoExercicio[],
  exercicios: readonly Exercicio[],
): Volume {
  const porId = new Map(exercicios.map((e) => [e.id, e]));
  const diretas = new Map<GrupoMuscular, number>();
  const indiretas = new Map<GrupoMuscular, number>();
  let semDia = false;
  for (const treino of treinos) {
    const vezes = Math.max(1, treino.dias_semana.length);
    for (const ligacao of ligacoes) {
      const exercicio = ligacao.treino_id === treino.id ? porId.get(ligacao.exercicio_id) : undefined;
      if (exercicio === undefined || ligacao.series_planejadas === 0) continue;
      if (treino.dias_semana.length === 0) semDia = true;
      const series = ligacao.series_planejadas * vezes;
      for (const m of exercicio.musculos_principais) {
        if (m !== 'outros') diretas.set(m, (diretas.get(m) ?? 0) + series);
      }
      for (const m of exercicio.musculos_secundarios) {
        if (m !== 'outros') indiretas.set(m, (indiretas.get(m) ?? 0) + series);
      }
    }
  }
  const musculos = GRUPOS_MUSCULARES.map((musculo) => {
    const direto = diretas.get(musculo) ?? 0;
    return { musculo, diretas: direto, total: direto + (indiretas.get(musculo) ?? 0) / 2 };
  })
    .filter((v) => v.total > 0)
    .sort((a, b) => b.total - a.total);
  return { musculos, semDia };
}

export async function lerVolume(db: IDBDatabase): Promise<Volume> {
  const [treinos, ligacoes, exercicios] = await Promise.all([
    listarAtivos(db, 'treino'),
    listarAtivos(db, 'treino_exercicio'),
    listarAtivos(db, 'exercicio'),
  ]);
  return volumeSemanal(treinos, ligacoes, exercicios);
}
