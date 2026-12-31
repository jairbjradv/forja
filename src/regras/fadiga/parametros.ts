/** Números do modelo de recuperação e volume, num lugar só para facilitar a revisão. */
import type { GrupoMuscular } from '../../dados/tipos';

export const HORA_MS = 3_600_000;
export const DIA_MS = 24 * HORA_MS;

/** Peso do músculo secundário do exercício (o principal vale 1). */
export const PESO_SECUNDARIO = 0.5;
/** Cada série útil anterior do músculo na sessão multiplica o valor da próxima por isto. */
export const RETORNO_POR_SERIE = 0.82;
/** Séries úteis por músculo na sessão, quando a prioridade não diz outra coisa. */
export const TETO_SESSAO_PADRAO = 6;
/** Peso extra na fadiga das séries feitas depois do teto. */
export const FATOR_ACIMA_DO_TETO = 1.5;

/** Séries que valem uma unidade de fadiga acumulada. */
export const SERIES_POR_UNIDADE = 8;
export const NOVIDADE_MIN = 0.75;
export const NOVIDADE_MAX = 1.5;
/** Séries semanais somadas aos dois lados da razão, para volume pequeno não a distorcer. */
export const NOVIDADE_SERIES_BASE = 4;

/** Com menos dias de histórico que isto, não há média para comparar: novidade 1. */
export const NOVIDADE_DIAS_MIN = 28;

export const LIMIAR_PRONTO = 0.25;
export const LIMIAR_FATIGADO = 0.5;

/** Meia-vida inicial da fadiga, em horas. */
export const MEIA_VIDA_H: Readonly<Record<GrupoMuscular, number>> = {
  peito: 30,
  costas: 30,
  trapezio: 30,
  ombros: 24,
  biceps: 24,
  triceps: 24,
  antebraco: 24,
  abdomen: 24,
  lombar: 48,
  quadriceps: 48,
  posteriores: 48,
  gluteos: 48,
  panturrilha: 48,
  adutores: 48,
  abdutores: 48,
};
/** Limites da calibração, em proporção da meia-vida inicial. */
export const MEIA_VIDA_FATOR_MIN = 0.7;
export const MEIA_VIDA_FATOR_MAX = 1.5;

/** Por quanto tempo a última série útil ainda estimula o músculo. */
export const JANELA_ESTIMULO_MS = 72 * HORA_MS;
export const SEMANA_MS = 7 * DIA_MS;
/** Sessões mais velhas que isto já não pesam na fadiga (só limita a conta). */
export const JANELA_FADIGA_MS = 60 * DIA_MS;
/** Melhor marca usada para estimar o RIR que falta. */
export const JANELA_MARCA_MS = 90 * DIA_MS;
/** Acima disto a estimativa de carga máxima não serve para estimar RIR. */
export const REPS_MAX_ESTIMATIVA = 12;
/** Vez anterior do exercício mais velha que isto não serve de comparação. */
export const JANELA_COMPARACAO_MS = 28 * DIA_MS;
/** Sinais mais velhos que isto não geram alerta. */
export const JANELA_ALERTAS_MS = 28 * DIA_MS;
/** Intervalo mínimo entre dois deloads sugeridos. */
export const INTERVALO_DELOAD_MS = 21 * DIA_MS;
