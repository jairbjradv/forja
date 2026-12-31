/** Leituras e gravações da tela Evolução. */
import { atualizar, criar, listarAtivos, obter } from '../../dados/repositorio';
import type { Medida, PesoCorporal } from '../../dados/tipos';
import { chaveDoTipo, evolucaoPorExercicio, porData, type EvolucaoDoExercicio } from './contas';

/** Já há um registro nesta data (deste tipo): corrija o que existe. */
export class DataJaRegistrada extends Error {
  override readonly name = 'DataJaRegistrada';
}

export async function lerEvolucao(db: IDBDatabase): Promise<EvolucaoDoExercicio[]> {
  const [sessoes, series] = await Promise.all([listarAtivos(db, 'sessao'), listarAtivos(db, 'serie')]);
  // Pelo id, para trazer também os excluídos: o histórico deles continua valendo para os gráficos.
  const ids = [...new Set(series.map((s) => s.exercicio_id))];
  const exercicios = await Promise.all(ids.map((id) => obter(db, 'exercicio', id)));
  return evolucaoPorExercicio(
    exercicios.filter((e) => e !== undefined),
    sessoes,
    series,
  );
}

export async function lerPeso(db: IDBDatabase): Promise<PesoCorporal[]> {
  return porData(await listarAtivos(db, 'peso_corporal'));
}

export async function lerMedidas(db: IDBDatabase): Promise<Medida[]> {
  return porData(await listarAtivos(db, 'medida'));
}

/**
 * Com `id`, corrige; sem, cria. Um peso por data: a recusa vale para registro
 * novo ou que muda de data (repetidos vindos do "Juntar" continuam corrigíveis).
 */
export async function salvarPeso(
  db: IDBDatabase,
  { id, data, kg }: { readonly id?: string | undefined; readonly data: string; readonly kg: number },
  agora: Date,
): Promise<PesoCorporal> {
  const registros = await listarAtivos(db, 'peso_corporal');
  const atual = registros.find((r) => r.id === id);
  if (atual?.data !== data && registros.some((r) => r.data === data)) throw new DataJaRegistrada();
  return id === undefined
    ? criar(db, 'peso_corporal', { data, kg }, agora)
    : atualizar(db, 'peso_corporal', id, { data, kg }, agora);
}

/** Com `id`, corrige; sem, cria (com a escrita do tipo já usada). Um registro por tipo e data. */
export async function salvarMedida(
  db: IDBDatabase,
  {
    id,
    data,
    tipo,
    valor,
  }: { readonly id?: string | undefined; readonly data: string; readonly tipo: string; readonly valor: number },
  agora: Date,
): Promise<Medida> {
  const chave = chaveDoTipo(tipo);
  const todas = porData(await listarAtivos(db, 'medida'));
  const doTipo = todas.filter((r) => chaveDoTipo(r.tipo) === chave);
  const atual = todas.find((r) => r.id === id);
  const mudouDeLugar = atual?.data !== data || chaveDoTipo(atual.tipo) !== chave;
  if (mudouDeLugar && doTipo.some((r) => r.data === data)) throw new DataJaRegistrada();
  return id === undefined
    ? criar(db, 'medida', { data, tipo: doTipo.at(-1)?.tipo ?? tipo, valor }, agora)
    : atualizar(db, 'medida', id, { data, tipo, valor }, agora);
}
