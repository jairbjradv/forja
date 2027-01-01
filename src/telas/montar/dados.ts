/**
 * Leitura e gravação de "Montar meu treino". Nada do que a pessoa já tem é apagado
 * nem sobrescrito: o treino montado entra como treinos novos. A única exceção é o
 * app sem uso nenhum, em que os treinos vazios da primeira abertura dão lugar aos
 * montados. A troca de nível só muda o exercício das linhas, e só depois do "sim".
 */
import type { EntradaCatalogo } from '../../catalogo/converter';
import { aguardar, emTransacao, proximoInstante } from '../../dados/banco';
import { ID_PERFIL, MAX_REGISTROS, criarContexto, idDoMusculo, validarRegistro } from '../../dados/esquema';
import { ErroIntegridade, listarAtivos, obter } from '../../dados/repositorio';
import type {
  AntesDaEnfase,
  DiaSemana,
  Exercicio,
  MusculoPrioridade,
  NivelPlano,
  Perfil,
  Sessao,
  Tabelas,
  Treino,
  TreinoExercicio,
} from '../../dados/tipos';
import { nivelDaExperiencia, type TreinoPlano } from '../../regras/plano/montar';
import { COMPLEMENTARES, aplicarEnfases, prioridadePadrao } from '../../regras/plano/prioridades';
import { calcularTrocas, linhaTrocada, motivoParaSubir, type MotivoDoNivel, type Troca } from '../../regras/plano/nivel';
import { EXCLUSAO_FRACA, sementeIntocada } from '../../semente/treinos';
import { sessaoEmAndamento } from '../../sessao/sessao';
import { idNoCatalogo, valoresDoCatalogo } from '../catalogo/conversao';
import { cadastradoPara, indexarCadastrados } from '../catalogo/dados';
import { chaveDoNome } from '../treino/gerenciar';
import { PLANO_VAZIO } from '../treino/plano';

/** O que a pessoa escolhe nas boas-vindas. */
export type Escolhas = Pick<Perfil, 'nivel' | 'enfases' | 'dias_semana' | 'equipamento'>;

export interface DadosMontagem {
  readonly perfil: Perfil | null;
  /** Há algum treino com exercícios. */
  readonly temTreinoMontado: boolean;
  /** As prioridades gravadas (tela de prioridade e montagens anteriores). */
  readonly prioridades: readonly MusculoPrioridade[];
}

export async function lerMontagem(db: IDBDatabase): Promise<DadosMontagem> {
  const [perfil, treinos, ligacoes, prioridades] = await Promise.all([
    obter(db, 'perfil', ID_PERFIL),
    listarAtivos(db, 'treino'),
    listarAtivos(db, 'treino_exercicio'),
    listarAtivos(db, 'musculo_prioridade'),
  ]);
  const ativos = new Set(treinos.map((t) => t.id));
  return {
    perfil: perfil === undefined || perfil.excluido ? null : perfil,
    temTreinoMontado: ligacoes.some((l) => ativos.has(l.treino_id)),
    prioridades,
  };
}

type TabelaGravada = 'exercicio' | 'treino' | 'treino_exercicio' | 'musculo_prioridade' | 'perfil';

/** Grava um registro novo ou alterado, com as regras do repositório, dentro da transação. */
async function gravar<T extends TabelaGravada>(
  tx: IDBTransaction,
  tabela: T,
  dados: Omit<Tabelas[T], 'atualizado_em' | 'excluido'> & { readonly excluido?: boolean },
  agora: Date,
  anterior?: Tabelas[T],
): Promise<Tabelas[T]> {
  const store = tx.objectStore(tabela);
  if (anterior === undefined && (await aguardar(store.count())) >= MAX_REGISTROS[tabela]) {
    throw new ErroIntegridade(
      `Limite de ${String(MAX_REGISTROS[tabela])} registros em ${tabela} atingido (os excluídos também contam).`,
    );
  }
  const atualizado_em = anterior === undefined ? agora.toISOString() : proximoInstante(anterior.atualizado_em, agora);
  const registro = validarRegistro(
    tabela,
    { excluido: false, ...dados, atualizado_em },
    tabela,
    criarContexto(new Date(atualizado_em)),
  );
  await aguardar(store.put(registro));
  return registro;
}

function todos<T extends keyof Tabelas>(tx: IDBTransaction, tabela: T): Promise<Tabelas[T][]> {
  return aguardar(tx.objectStore(tabela).getAll() as IDBRequest<Tabelas[T][]>);
}

/** Os treinos vazios e intocados da primeira abertura, se o app nunca foi usado; senão nenhum. */
function sementesSemUso(
  treinos: readonly Treino[],
  exercicios: readonly Exercicio[],
  ligacoes: readonly TreinoExercicio[],
  sessoes: readonly Sessao[],
): readonly Treino[] {
  if (exercicios.length > 0 || ligacoes.length > 0 || sessoes.length > 0) return [];
  const ativos = treinos.filter((t) => !t.excluido);
  return ativos.every(sementeIntocada) ? ativos : [];
}

/** "Upper A", ou "Upper A 2" se já existe. Reserva o nome escolhido. */
function nomeLivre(nome: string, emUso: Set<string>): string {
  let livre = nome;
  for (let n = 2; emUso.has(chaveDoNome(livre)); n++) livre = `${nome} ${String(n)}`;
  emUso.add(chaveDoNome(livre));
  return livre;
}

/**
 * Grava o que as ênfases mudam (ver `aplicarEnfases`) e, ao montar, a Manutenção dos
 * complementares que não têm registro. Devolve o que o perfil precisa lembrar.
 */
async function gravarPrioridades(
  tx: IDBTransaction,
  escolhas: Escolhas,
  antes: readonly AntesDaEnfase[],
  montando: boolean,
  agora: Date,
): Promise<readonly AntesDaEnfase[]> {
  const registros = await todos(tx, 'musculo_prioridade');
  const aplicadas = aplicarEnfases(escolhas.enfases, registros, antes);
  const novos = [...aplicadas.mudancas];
  if (montando) {
    // Só onde a pessoa ainda não escolheu nada.
    const comRegistro = new Set(registros.filter((r) => !r.excluido).map((r) => r.musculo));
    for (const musculo of COMPLEMENTARES) {
      if (!comRegistro.has(musculo) && !novos.some((n) => n.musculo === musculo)) novos.push(prioridadePadrao(musculo));
    }
  }
  for (const dados of novos) {
    const atual = registros.find((r) => r.musculo === dados.musculo);
    const id = idDoMusculo('musculo_prioridade', dados.musculo);
    const { musculo, nivel, meta_semanal, mvr, teto_sessao } = dados;
    await gravar(tx, 'musculo_prioridade', { id, musculo, nivel, meta_semanal, mvr, teto_sessao }, agora, atual);
  }
  return aplicadas.antes;
}

const TABELAS_DA_MONTAGEM = [
  'exercicio',
  'treino',
  'treino_exercicio',
  'sessao',
  'musculo_prioridade',
  'perfil',
] as const;

/**
 * Salva o perfil e, com `plano`, cria os treinos montados, tudo numa transação só.
 * `plano` null = a pessoa vai montar o próprio treino.
 */
export function salvarMontagem(
  db: IDBDatabase,
  escolhas: Escolhas,
  plano: readonly TreinoPlano[] | null,
  agora: Date,
): Promise<void> {
  return emTransacao(db, TABELAS_DA_MONTAGEM, 'readwrite', async (tx) => {
    const anterior = (await todos(tx, 'perfil')).find((p) => p.id === ID_PERFIL);
    const vigente = anterior === undefined || anterior.excluido ? undefined : anterior;
    const treinosDoPlano: string[] = [];

    if (plano !== null) {
      const exercicios = await todos(tx, 'exercicio');
      const ligacoes = await todos(tx, 'treino_exercicio');
      const treinos = await todos(tx, 'treino');
      const vazios = sementesSemUso(treinos, exercicios, ligacoes, await todos(tx, 'sessao'));
      for (const treino of vazios) {
        await aguardar(tx.objectStore('treino').put({ ...treino, excluido: true, atualizado_em: EXCLUSAO_FRACA }));
      }
      const removidos = new Set(vazios.map((t) => t.id));
      const nomes = new Set(treinos.filter((t) => !t.excluido && !removidos.has(t.id)).map((t) => chaveDoNome(t.nome)));
      const ativos = exercicios.filter((e) => !e.excluido);

      for (const treino of plano) {
        const treinoId = crypto.randomUUID();
        treinosDoPlano.push(treinoId);
        await gravar(
          tx,
          'treino',
          { id: treinoId, nome: nomeLivre(treino.nome, nomes), dias_semana: [treino.dia], observacao: null },
          agora,
        );
        for (const [ordem, linha] of treino.linhas.entries()) {
          let exercicio = cadastradoPara(indexarCadastrados(ativos, new Set()), linha.entrada);
          if (exercicio === undefined) {
            exercicio = await gravar(tx, 'exercicio', novoExercicio(linha.entrada), agora);
            ativos.push(exercicio);
          }
          await gravar(
            tx,
            'treino_exercicio',
            {
              id: crypto.randomUUID(),
              treino_id: treinoId,
              exercicio_id: exercicio.id,
              ordem,
              series_planejadas: linha.series,
              ...PLANO_VAZIO,
            },
            agora,
          );
        }
      }
    }

    const antes_das_enfases = await gravarPrioridades(
      tx,
      escolhas,
      vigente?.antes_das_enfases ?? [],
      plano !== null,
      agora,
    );
    // Refazer com a mesma experiência não desce o nível já alcançado.
    const mesmaExperiencia = vigente?.nivel === escolhas.nivel;
    const nivel_plano: NivelPlano = mesmaExperiencia ? vigente.nivel_plano : nivelDaExperiencia(escolhas.nivel);
    const mantemInicio = mesmaExperiencia && plano === null;
    await gravar(
      tx,
      'perfil',
      {
        id: ID_PERFIL,
        ...escolhas,
        nivel_plano,
        inicio_nivel: mantemInicio ? vigente.inicio_nivel : agora.toISOString(),
        adiado_em: null,
        treinos_do_plano: plano === null ? (vigente?.treinos_do_plano ?? []) : treinosDoPlano,
        antes_das_enfases,
      },
      agora,
      anterior,
    );
  });
}

function novoExercicio(entrada: EntradaCatalogo): Omit<Exercicio, 'atualizado_em' | 'excluido'> {
  const v = valoresDoCatalogo(entrada);
  return {
    id: crypto.randomUUID(),
    catalogo_id: v.catalogoId,
    nome: v.nome,
    equipamento: v.equipamento,
    estabilidade: v.estabilidade,
    incremento_kg: v.incremento,
    musculos_principais: v.principais,
    musculos_secundarios: v.secundarios,
  };
}

// ------------------------------------------------------------------ próximo nível

export interface TrocaNaTela extends Troca {
  readonly treino: string;
}

export interface OfertaDeNivel {
  readonly nivel: NivelPlano;
  readonly motivo: MotivoDoNivel;
  readonly trocas: readonly TrocaNaTela[];
}

/** As trocas possíveis nos treinos montados, para o nível seguinte ao do perfil. */
function trocasDoPerfil(
  perfil: Perfil,
  treinos: readonly Treino[],
  ligacoes: readonly TreinoExercicio[],
  exercicios: readonly Exercicio[],
  catalogo: readonly EntradaCatalogo[],
): TrocaNaTela[] {
  if (perfil.nivel_plano >= 3) return [];
  const doPlano = new Map(
    treinos.filter((t) => !t.excluido && perfil.treinos_do_plano.includes(t.id)).map((t) => [t.id, t.nome]),
  );
  const porId = new Map(exercicios.map((e) => [e.id, e]));
  const noCatalogo = (id: string | null): string | null => {
    const exercicio = id === null ? undefined : porId.get(id);
    return exercicio === undefined ? null : idNoCatalogo(catalogo, exercicio);
  };
  const linhas = ligacoes
    .filter((l) => !l.excluido && doPlano.has(l.treino_id) && porId.get(l.exercicio_id)?.excluido === false)
    .sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))
    .map((l) => ({
      id: l.id,
      treino_id: l.treino_id,
      catalogo_id: noCatalogo(l.exercicio_id),
      alternativa_catalogo_id: noCatalogo(l.alternativa_id),
    }));
  return calcularTrocas(linhas, (perfil.nivel_plano + 1) as NivelPlano, perfil.equipamento, catalogo).map((t) => ({
    ...t,
    treino: doPlano.get(t.treino_id) ?? '',
  }));
}

/** O convite para o próximo nível, se é hora e há o que trocar. */
export async function lerOferta(
  db: IDBDatabase,
  perfil: Perfil,
  agora: Date,
  carregar: () => Promise<readonly EntradaCatalogo[]>,
): Promise<OfertaDeNivel | null> {
  if (perfil.nivel_plano >= 3 || perfil.treinos_do_plano.length === 0) return null;
  const [sessoes, series] = await Promise.all([listarAtivos(db, 'sessao'), listarAtivos(db, 'serie')]);
  const motivo = motivoParaSubir({ perfil, sessoes, series, agora });
  // No meio de um treino não se pergunta nada.
  if (motivo === null || (await sessaoEmAndamento(db, undefined, agora)) !== null) return null;
  const [treinos, ligacoes, exercicios] = await Promise.all([
    listarAtivos(db, 'treino'),
    listarAtivos(db, 'treino_exercicio'),
    listarAtivos(db, 'exercicio'),
  ]);
  const trocas = trocasDoPerfil(perfil, treinos, ligacoes, exercicios, await carregar());
  return trocas.length === 0 ? null : { nivel: (perfil.nivel_plano + 1) as NivelPlano, motivo, trocas };
}

/**
 * Aceita o `nivelNovo`: troca os exercícios e reinicia a contagem. Se o perfil já
 * não está no nível anterior (outra aba aceitou), não faz nada.
 */
export function subirNivel(
  db: IDBDatabase,
  nivelNovo: NivelPlano,
  catalogo: readonly EntradaCatalogo[],
  agora: Date,
): Promise<void> {
  return emTransacao(db, TABELAS_DA_MONTAGEM, 'readwrite', async (tx) => {
    const perfil = (await todos(tx, 'perfil')).find((p) => p.id === ID_PERFIL && !p.excluido);
    if (perfil?.nivel_plano !== nivelNovo - 1) return;
    const exercicios = await todos(tx, 'exercicio');
    const ligacoes = await todos(tx, 'treino_exercicio');
    const trocas = trocasDoPerfil(perfil, await todos(tx, 'treino'), ligacoes, exercicios, catalogo);
    const ativos = exercicios.filter((e) => !e.excluido);
    for (const troca of trocas) {
      const linha = ligacoes.find((l) => l.id === troca.ligacao_id);
      if (linha === undefined) continue;
      let exercicio = cadastradoPara(indexarCadastrados(ativos, new Set()), troca.para);
      if (exercicio === undefined) {
        exercicio = await gravar(tx, 'exercicio', novoExercicio(troca.para), agora);
        ativos.push(exercicio);
      }
      const alternativa = ativos.find((e) => e.id === linha.alternativa_id);
      await gravar(tx, 'treino_exercicio', linhaTrocada(linha, exercicio, alternativa), agora, linha);
    }
    await gravar(
      tx,
      'perfil',
      { ...perfil, nivel_plano: nivelNovo, inicio_nivel: agora.toISOString(), adiado_em: null },
      agora,
      perfil,
    );
  });
}

/** "Agora não": volta a perguntar daqui a algumas semanas. */
export function adiarNivel(db: IDBDatabase, agora: Date): Promise<void> {
  return emTransacao(db, ['perfil'], 'readwrite', async (tx) => {
    const perfil = (await todos(tx, 'perfil')).find((p) => p.id === ID_PERFIL && !p.excluido);
    if (perfil !== undefined) await gravar(tx, 'perfil', { ...perfil, adiado_em: agora.toISOString() }, agora, perfil);
  });
}

/** Dias marcados quando ainda não há perfil. */
export const DIAS_PADRAO: readonly DiaSemana[] = [1, 3, 5];
