/** Textos das telas de recuperação e volume. */
import type { NivelPrioridade } from '../../dados/tipos';
import { METAS, RIR_NO_DELOAD, type EstadoMuscular, type MotivoVolume, type SituacaoMeta } from '../../regras/fadiga';

export const ROTULO_NIVEL: Readonly<Record<NivelPrioridade, string>> = {
  manutencao: 'Manutenção',
  desenvolvimento: 'Desenvolvimento',
  foco: 'Foco',
};

export const ROTULO_ESTADO: Readonly<Record<EstadoMuscular, string>> = {
  pronto: 'Pronto',
  recuperando: 'Recuperando',
  fatigado: 'Cansado',
};

export const ROTULO_SITUACAO: Readonly<Record<SituacaoMeta, string>> = {
  abaixo: 'Abaixo da meta',
  na_meta: 'Na meta',
  acima: 'Acima da meta',
};

export const TEXTO_MOTIVO: Readonly<Record<MotivoVolume, string>> = {
  progrediu: 'Você progrediu na semana passada.',
  topo_da_faixa: 'Já está no máximo de Desenvolvimento. Para subir mais, mude para Foco.',
  sem_progresso: 'Sem progresso na semana passada.',
  abaixo_da_meta: 'Você fez menos séries que a meta.',
  sem_comparacao: 'Falta treino para comparar.',
  dor_articular: 'Houve dor nas articulações na semana passada.',
  energia_baixa: 'A energia ficou baixa na semana passada.',
  sem_checkin: 'Faltam respostas de energia e de dor nas articulações da semana passada.',
  alerta_recuperacao: 'Há sinais de que falta recuperação.',
  deload: 'Semana leve em andamento.',
  alerta_desempenho: 'O desempenho parou ou caiu.',
};

export const TEXTO_SEMANA_LEVE = `metade das séries válidas, com a mesma carga, parando quando ainda sobrarem ${String(RIR_NO_DELOAD)} repetições`;

export const numero = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export const seriesUteis = (n: number): string => `${numero(n)} ${n === 1 ? 'série útil' : 'séries úteis'}`;

/** "8 a 12" ou "10 ou mais". */
export function faixaDoNivel(nivel: NivelPrioridade): string {
  const { minimo, maximo } = METAS[nivel];
  return maximo === null ? `${String(minimo)} ou mais` : `${String(minimo)} a ${String(maximo)}`;
}

/** Tempo até o músculo ficar pronto. */
export function textoEspera(horas: number): string {
  const total = Math.max(1, Math.ceil(horas));
  if (total < 24) return `cerca de ${String(total)} h`;
  const dias = Math.floor(total / 24);
  const resto = total % 24;
  return `cerca de ${String(dias)} ${dias === 1 ? 'dia' : 'dias'}${resto === 0 ? '' : ` e ${String(resto)} h`}`;
}
