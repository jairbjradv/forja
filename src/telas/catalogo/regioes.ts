/** Regiões do filtro da busca e a ligação delas com os músculos do app. */
import type { MusculoExercicio } from '../../dados/tipos';

export const REGIOES = ['pernas', 'peito', 'costas', 'ombros', 'bracos', 'abdomen'] as const;
export type Regiao = (typeof REGIOES)[number];

export const ROTULO_REGIAO: Readonly<Record<Regiao, string>> = {
  pernas: 'Pernas',
  peito: 'Peito',
  costas: 'Costas',
  ombros: 'Ombros',
  bracos: 'Braços',
  abdomen: 'Abdômen',
};

/** Músculo principal → região. `outros` e o cardio (sem músculo) ficam fora das regiões. */
const REGIAO_DO_MUSCULO: Readonly<Partial<Record<MusculoExercicio, Regiao>>> = {
  quadriceps: 'pernas',
  posteriores: 'pernas',
  gluteos: 'pernas',
  panturrilha: 'pernas',
  adutores: 'pernas',
  abdutores: 'pernas',
  peito: 'peito',
  costas: 'costas',
  trapezio: 'costas',
  lombar: 'costas',
  ombros: 'ombros',
  biceps: 'bracos',
  triceps: 'bracos',
  antebraco: 'bracos',
  abdomen: 'abdomen',
};

export function regiaoDoMusculo(musculo: MusculoExercicio | null): Regiao | null {
  return musculo === null ? null : (REGIAO_DO_MUSCULO[musculo] ?? null);
}
