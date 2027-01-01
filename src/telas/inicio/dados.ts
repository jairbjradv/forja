import { lerConfig, listarAtivos } from '../../dados/repositorio';
import type { MusculoExercicio, Treino } from '../../dados/tipos';
import { ehEmAndamento, ultimasSeries } from '../../sessao/sessao';
import { idsDoPlano, ordenarTreinos, proximoTreino, treinoDeHoje, type ProximoTreino } from '../../sessao/hoje';

const MS_POR_DIA = 24 * 60 * 60 * 1000;

export interface ResumoTreino {
  readonly treino: Treino;
  readonly exercicios: number;
  /** Músculos principais dos exercícios, sem repetir, na ordem em que aparecem. */
  readonly musculos: readonly MusculoExercicio[];
  /** Há sessão finalizada deste treino na semana (segunda a domingo). */
  readonly feitoNaSemana: boolean;
  /** Há sessão finalizada deste treino que começou hoje (dia local). */
  readonly concluidoHoje: boolean;
  readonly emAndamento: boolean;
}

export interface DadosInicio {
  readonly agora: Date;
  readonly resumos: readonly ResumoTreino[];
  readonly hoje: ResumoTreino | undefined;
  readonly proximo: { readonly resumo: ResumoTreino; readonly emDias: number; readonly diaSemana: ProximoTreino['diaSemana'] } | undefined;
  readonly ultimoBackupEm: string | null;
  readonly lembreteDias: number;
}

/** Hoje 00:00 (hora local). */
export function inicioDoDia(agora: Date): Date {
  return new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
}

/** Segunda-feira 00:00 (hora local) da semana de `agora`. */
export function inicioDaSemana(agora: Date): Date {
  const dia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  dia.setDate(dia.getDate() - ((dia.getDay() + 6) % 7));
  return dia;
}

export interface SituacaoBackup {
  /** Passou do prazo do lembrete (ou nunca houve backup). */
  readonly atrasado: boolean;
  /** Dias desde o último backup; null se nunca houve. */
  readonly dias: number | null;
}

/** Aviso de backup: nulo ou mais antigo que `lembreteDias`. */
export function situacaoDoBackup(ultimoBackupEm: string | null, lembreteDias: number, agora: Date): SituacaoBackup {
  if (ultimoBackupEm === null) return { atrasado: true, dias: null };
  const decorrido = Math.max(0, agora.getTime() - Date.parse(ultimoBackupEm));
  return { atrasado: decorrido > lembreteDias * MS_POR_DIA, dias: Math.floor(decorrido / MS_POR_DIA) };
}

export async function lerInicio(db: IDBDatabase, agora: Date): Promise<DadosInicio> {
  const [treinos, ligacoes, exercicios, sessoes, series, config, doPlano] = await Promise.all([
    listarAtivos(db, 'treino'),
    listarAtivos(db, 'treino_exercicio'),
    listarAtivos(db, 'exercicio'),
    listarAtivos(db, 'sessao'),
    listarAtivos(db, 'serie'),
    lerConfig(db),
    idsDoPlano(db),
  ]);
  const exercicioPorId = new Map(exercicios.map((e) => [e.id, e]));
  const ultimas = ultimasSeries(series);
  const semana = inicioDaSemana(agora).getTime();
  const hoje = inicioDoDia(agora).getTime();

  const resumir = (treino: Treino): ResumoTreino => {
    const doTreino = ligacoes
      .filter((l) => l.treino_id === treino.id && exercicioPorId.has(l.exercicio_id))
      .sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id));
    const musculos = new Set<MusculoExercicio>();
    for (const ligacao of doTreino) {
      for (const musculo of exercicioPorId.get(ligacao.exercicio_id)?.musculos_principais ?? []) {
        if (musculo !== 'outros') musculos.add(musculo);
      }
    }
    const sessoesDoTreino = sessoes.filter((s) => s.treino_id === treino.id);
    return {
      treino,
      exercicios: doTreino.length,
      musculos: [...musculos],
      feitoNaSemana: sessoesDoTreino.some((s) => s.fim !== null && Date.parse(s.inicio) >= semana),
      concluidoHoje: sessoesDoTreino.some((s) => s.fim !== null && Date.parse(s.inicio) >= hoje),
      emAndamento: sessoesDoTreino.some((s) => ehEmAndamento(s, agora, ultimas.get(s.id))),
    };
  };

  const resumos = ordenarTreinos(treinos).map(resumir);
  const resumoDe = (treino: Treino): ResumoTreino | undefined => resumos.find((r) => r.treino.id === treino.id);
  const deHoje = treinoDeHoje(treinos, agora, doPlano);
  const seguinte = proximoTreino(treinos, agora, doPlano);
  const resumoSeguinte = seguinte === undefined ? undefined : resumoDe(seguinte.treino);

  return {
    agora,
    resumos,
    hoje: deHoje === undefined ? undefined : resumoDe(deHoje),
    proximo:
      seguinte === undefined || resumoSeguinte === undefined
        ? undefined
        : { resumo: resumoSeguinte, emDias: seguinte.emDias, diaSemana: seguinte.diaSemana },
    ultimoBackupEm: config.ultimo_backup_em,
    lembreteDias: config.lembrete_dias,
  };
}
