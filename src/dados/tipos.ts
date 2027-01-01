/**
 * Tipos das tabelas guardadas no aparelho (IndexedDB) e no arquivo de backup.
 *
 * Nomes de campo em snake_case. Todo registro tem `id` (UUID), `atualizado_em`
 * (ISO 8601 em UTC, com Z) e `excluido` (exclusão lógica): é o que permite o
 * "Juntar" do backup decidir, registro a registro, qual versão vale.
 *
 * O catálogo de exercícios é fixo (vem com o app) e por isso não aparece aqui.
 */

/**
 * Grupos musculares que contam séries e metas.
 *
 * ATENÇÃO: só acrescentar no FIM. A posição de cada grupo entra no id fixo dos
 * registros por músculo (ver `idDoMusculo`); mudar a ordem trocaria os ids e
 * quebraria backups e o "Juntar" entre aparelhos.
 */
export const GRUPOS_MUSCULARES = [
  'peito',
  'costas',
  'trapezio',
  'ombros',
  'biceps',
  'triceps',
  'antebraco',
  'abdomen',
  'lombar',
  'quadriceps',
  'posteriores',
  'gluteos',
  'panturrilha',
  'adutores',
  'abdutores',
] as const;
export type GrupoMuscular = (typeof GRUPOS_MUSCULARES)[number];

/**
 * Músculos de um exercício: os grupos acima mais `outros`, para músculos que
 * aparecem no exercício mas ficam fora das metas (não contam série).
 */
export const MUSCULOS_EXERCICIO = [...GRUPOS_MUSCULARES, 'outros'] as const;
export type MusculoExercicio = (typeof MUSCULOS_EXERCICIO)[number];

export const EQUIPAMENTOS = ['maquina', 'polia', 'smith', 'barra', 'halter', 'peso_corporal', 'outros'] as const;
export type Equipamento = (typeof EQUIPAMENTOS)[number];

export const ESTABILIDADES = ['alta', 'media', 'baixa'] as const;
export type Estabilidade = (typeof ESTABILIDADES)[number];

export const NIVEIS_PRIORIDADE = ['manutencao', 'desenvolvimento', 'foco'] as const;
export type NivelPrioridade = (typeof NIVEIS_PRIORIDADE)[number];

export const TIPOS_SERIE = ['aquecimento', 'preparo', 'valida'] as const;
export type TipoSerie = (typeof TIPOS_SERIE)[number];

/** Sinal da calibração da meia-vida: aumentar ou diminuir. */
export const SINAIS_CALIBRACAO = ['aumentar', 'diminuir'] as const;
export type SinalCalibracao = (typeof SINAIS_CALIBRACAO)[number];

/** Experiência declarada nas boas-vindas. */
export const NIVEIS_EXPERIENCIA = ['iniciante', 'intermediario', 'avancado'] as const;
export type NivelExperiencia = (typeof NIVEIS_EXPERIENCIA)[number];

/** Preferência de equipamento do treino montado pelo app. */
export const PREFERENCIAS_EQUIPAMENTO = ['tanto_faz', 'maquina', 'livre', 'barra'] as const;
export type PreferenciaEquipamento = (typeof PREFERENCIAS_EQUIPAMENTO)[number];

/** Nível do treino montado: define quais exercícios entram (1 = mais estáveis). */
export const NIVEIS_PLANO = [1, 2, 3] as const;
export type NivelPlano = (typeof NIVEIS_PLANO)[number];

/** Dia da semana: 0 = domingo ... 6 = sábado (como `Date.getDay()`). */
export type DiaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Nota de 1 a 5 (check-in). */
export type Nota = 1 | 2 | 3 | 4 | 5;

export interface RegistroBase {
  readonly id: string;
  readonly atualizado_em: string;
  readonly excluido: boolean;
}

export interface Exercicio extends RegistroBase {
  readonly catalogo_id: string | null;
  readonly nome: string;
  readonly equipamento: Equipamento;
  readonly estabilidade: Estabilidade;
  readonly incremento_kg: number;
  readonly musculos_principais: readonly MusculoExercicio[];
  readonly musculos_secundarios: readonly MusculoExercicio[];
}

export interface MusculoPrioridade extends RegistroBase {
  readonly musculo: GrupoMuscular;
  readonly nivel: NivelPrioridade;
  readonly meta_semanal: number;
  readonly mvr: number | null;
  readonly teto_sessao: number;
}

export interface Treino extends RegistroBase {
  readonly nome: string;
  readonly dias_semana: readonly DiaSemana[];
  /** Regras e lembretes do treino (várias linhas), ou null. */
  readonly observacao: string | null;
}

export interface TreinoExercicio extends RegistroBase {
  readonly treino_id: string;
  readonly exercicio_id: string;
  readonly ordem: number;
  readonly series_planejadas: number;
  /** Faixa de repetições planejada (as duas preenchidas, ou as duas null). */
  readonly reps_min: number | null;
  readonly reps_max: number | null;
  /** Descanso deste exercício neste treino; null = o dos Ajustes. */
  readonly descanso_s: number | null;
  /** Exercício que pode ser feito no lugar deste ("Hack ou Pêndulo"). */
  readonly alternativa_id: string | null;
  readonly observacao: string | null;
}

export interface Sessao extends RegistroBase {
  readonly treino_id: string;
  readonly inicio: string;
  readonly fim: string | null;
  readonly sono: Nota | null;
  readonly energia: Nota | null;
  readonly estresse: Nota | null;
  readonly dor_articular: Nota | null;
  readonly reduzir_5: boolean;
  readonly pulou_checkin: boolean;
  readonly so_cansaco: boolean | null;
}

export interface DorCheckin extends RegistroBase {
  readonly sessao_id: string;
  readonly musculo: GrupoMuscular;
  readonly nota: Nota;
}

export interface Serie extends RegistroBase {
  readonly sessao_id: string;
  readonly exercicio_id: string;
  readonly tipo: TipoSerie;
  readonly peso_kg: number;
  readonly reps: number;
  readonly rir: number | null;
  readonly feita_em: string;
}

export interface PesoCorporal extends RegistroBase {
  /** Data local, AAAA-MM-DD. */
  readonly data: string;
  readonly kg: number;
}

export interface Medida extends RegistroBase {
  /** Data local, AAAA-MM-DD. */
  readonly data: string;
  readonly tipo: string;
  readonly valor: number;
}

export interface CalibracaoMusculo extends RegistroBase {
  readonly musculo: GrupoMuscular;
  readonly meia_vida_h: number;
  readonly ultimo_ajuste_em: string | null;
  readonly sinais_pendentes: readonly SinalCalibracao[];
}

export interface Sugestao extends RegistroBase {
  readonly sessao_id: string;
  readonly musculo: GrupoMuscular | null;
  readonly tipo: string;
  /** null = ainda sem resposta. */
  readonly aceita: boolean | null;
}

export interface Config extends RegistroBase {
  /** Deste aparelho: não vem do backup. */
  readonly ultimo_backup_em: string | null;
  readonly lembrete_dias: number;
  /** Quando `lembrete_dias` mudou: é o que o "Juntar" compara (não o atualizado_em). */
  readonly lembrete_atualizado_em: string;
  /** Deste aparelho: não vem do backup. */
  readonly versao_esquema: number;
}

/** Perfil das boas-vindas: um registro só, com id fixo (`ID_PERFIL`). */
/** Como um músculo estava antes de a ênfase do perfil o pôr em Foco (null: sem registro). */
export interface AntesDaEnfase {
  readonly musculo: GrupoMuscular;
  readonly nivel: NivelPrioridade | null;
  readonly meta_semanal: number | null;
}

export interface Perfil extends RegistroBase {
  readonly nivel: NivelExperiencia;
  /** Músculos que a pessoa quer priorizar (Foco). */
  readonly enfases: readonly GrupoMuscular[];
  readonly dias_semana: readonly DiaSemana[];
  readonly equipamento: PreferenciaEquipamento;
  readonly nivel_plano: NivelPlano;
  /** Quando começou o `nivel_plano` atual. */
  readonly inicio_nivel: string;
  /** Última vez que a pessoa respondeu "Agora não" à troca de nível. */
  readonly adiado_em: string | null;
  /** Treinos criados pelo app (vazio = a pessoa monta o próprio). */
  readonly treinos_do_plano: readonly string[];
  /** Para desmarcar uma ênfase sem desfazer o que a pessoa escolheu na tela de prioridade. */
  readonly antes_das_enfases: readonly AntesDaEnfase[];
}

/** Mapa nome da tabela → tipo do registro. */
export interface Tabelas {
  exercicio: Exercicio;
  musculo_prioridade: MusculoPrioridade;
  treino: Treino;
  treino_exercicio: TreinoExercicio;
  sessao: Sessao;
  dor_checkin: DorCheckin;
  serie: Serie;
  peso_corporal: PesoCorporal;
  medida: Medida;
  calibracao_musculo: CalibracaoMusculo;
  sugestao: Sugestao;
  perfil: Perfil;
  config: Config;
}

export type NomeTabela = keyof Tabelas;

/** Um `true` por tabela: o compilador acusa se faltar ou sobrar alguma. */
const TODAS: Readonly<Record<NomeTabela, true>> = {
  exercicio: true,
  musculo_prioridade: true,
  treino: true,
  treino_exercicio: true,
  sessao: true,
  dor_checkin: true,
  serie: true,
  peso_corporal: true,
  medida: true,
  calibracao_musculo: true,
  sugestao: true,
  perfil: true,
  config: true,
};

/** Todas as tabelas, na ordem usada para exportar e validar. */
export const TABELAS = Object.keys(TODAS) as readonly NomeTabela[];

/** Campos que o repositório preenche sozinho. */
export type CamposAutomaticos = keyof RegistroBase;

/** Tabelas de dados (a config tem API própria no repositório). */
export type TabelaDados = Exclude<NomeTabela, 'config'>;

/** O que se passa ao criar um registro (sem id, atualizado_em e excluido). */
export type DadosNovos<T extends NomeTabela> = Omit<Tabelas[T], CamposAutomaticos>;

/** Conteúdo de todas as tabelas (exportação, importação). */
export type ConteudoTabelas = { [T in NomeTabela]: Tabelas[T][] };
