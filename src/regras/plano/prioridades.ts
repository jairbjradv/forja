/**
 * A prioridade que vale para o treino montado. As metas são as de `regras/fadiga`: o que
 * está gravado (tela de prioridade, sugestões de volume) manda, e as ênfases do perfil
 * entram como Foco por cima. O que a pessoa escolheu fora do perfil nunca é desfeito.
 */
import { GRUPOS_MUSCULARES, type AntesDaEnfase, type GrupoMuscular, type MusculoPrioridade } from '../../dados/tipos';
import { METAS, dadosParaNivel, prioridadeDe, type DadosPrioridade } from '../fadiga';

/** Grandes primeiro: os exercícios deles já contam para os menores (secundários). */
export const GRANDES: readonly GrupoMuscular[] = ['peito', 'costas', 'quadriceps', 'posteriores'];
export const PRINCIPAIS: readonly GrupoMuscular[] = [...GRANDES, 'gluteos', 'ombros', 'biceps', 'triceps'];
export const COMPLEMENTARES: readonly GrupoMuscular[] = GRUPOS_MUSCULARES.filter((m) => !PRINCIPAIS.includes(m));

type Registro = DadosPrioridade & Partial<Pick<MusculoPrioridade, 'excluido'>>;

const gravada = (musculo: GrupoMuscular, registros: readonly Registro[]): DadosPrioridade | undefined =>
  registros.find((r) => r.musculo === musculo && r.excluido !== true);

/** Sem nada gravado: os principais em Desenvolvimento, os complementares em Manutenção. */
export function prioridadePadrao(musculo: GrupoMuscular): DadosPrioridade {
  const base = prioridadeDe(musculo, []);
  return PRINCIPAIS.includes(musculo) ? base : dadosParaNivel(base, 'manutencao');
}

/** Por músculo: a gravada (ou o padrão), com as ênfases em Foco. */
export function prioridadesDoPlano(
  enfases: readonly GrupoMuscular[],
  registros: readonly Registro[] = [],
): ReadonlyMap<GrupoMuscular, DadosPrioridade> {
  return new Map(
    GRUPOS_MUSCULARES.map((musculo) => {
      const atual = gravada(musculo, registros) ?? prioridadePadrao(musculo);
      return [musculo, enfases.includes(musculo) ? dadosParaNivel(atual, 'foco') : atual];
    }),
  );
}

export interface EnfasesAplicadas {
  /** Uma por músculo, como fica depois de gravar. */
  readonly efetivas: readonly DadosPrioridade[];
  /** Só o que precisa ser gravado. */
  readonly mudancas: readonly DadosPrioridade[];
  /** Os músculos que a ênfase pôs em Foco e como estavam antes. */
  readonly antes: readonly AntesDaEnfase[];
}

/**
 * Marcar a ênfase põe o músculo em Foco e guarda como ele estava. Desmarcar devolve o
 * que estava, só se o Foco foi a ênfase que pôs: um Foco da própria pessoa fica.
 */
export function aplicarEnfases(
  enfases: readonly GrupoMuscular[],
  registros: readonly Registro[],
  antes: readonly AntesDaEnfase[],
): EnfasesAplicadas {
  const mudancas: DadosPrioridade[] = [];
  const guardados: AntesDaEnfase[] = [];
  const efetivas = GRUPOS_MUSCULARES.map((musculo) => {
    const atual = gravada(musculo, registros);
    const marcado = antes.find((a) => a.musculo === musculo);
    const mudar = (novo: DadosPrioridade): DadosPrioridade => {
      mudancas.push(novo);
      return novo;
    };
    if (enfases.includes(musculo)) {
      if (atual?.nivel === 'foco') {
        if (marcado !== undefined) guardados.push(marcado);
        return atual;
      }
      guardados.push({ musculo, nivel: atual?.nivel ?? null, meta_semanal: atual?.meta_semanal ?? null });
      return mudar(dadosParaNivel(atual ?? prioridadePadrao(musculo), 'foco'));
    }
    if (marcado !== undefined && atual?.nivel === 'foco') {
      const nivel = marcado.nivel ?? prioridadePadrao(musculo).nivel;
      return mudar({ ...atual, nivel, meta_semanal: marcado.meta_semanal ?? METAS[nivel].minimo });
    }
    return atual ?? prioridadePadrao(musculo);
  });
  return { efetivas, mudancas, antes: guardados };
}
