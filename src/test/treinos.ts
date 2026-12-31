// Ajudantes dos testes de tela: exercícios nos treinos e séries nas sessões.
import { criar } from '../dados/repositorio';
import type { Exercicio, Serie, TipoSerie } from '../dados/tipos';
import { PLANO_VAZIO } from '../telas/treino/plano';
import { SEGUNDA } from './ui';

/** Cria um exercício e o põe no treino (`planejadas` séries). Devolve o exercício e o id da ligação. */
export async function exercicioNoTreino(
  db: IDBDatabase,
  treinoId: string,
  nome: string,
  { planejadas = 3, ordem = 0, agora = SEGUNDA }: { planejadas?: number; ordem?: number; agora?: Date } = {},
): Promise<{ exercicio: Exercicio; ligacaoId: string }> {
  const exercicio = await criar(
    db,
    'exercicio',
    {
      catalogo_id: null,
      nome,
      equipamento: 'maquina',
      estabilidade: 'alta',
      incremento_kg: 2.5,
      musculos_principais: ['peito'],
      musculos_secundarios: [],
    },
    agora,
  );
  const ligacao = await criar(
    db,
    'treino_exercicio',
    { treino_id: treinoId, exercicio_id: exercicio.id, ordem, series_planejadas: planejadas, ...PLANO_VAZIO },
    agora,
  );
  return { exercicio, ligacaoId: ligacao.id };
}

/** Registra uma série na sessão. */
export function registrarSerie(
  db: IDBDatabase,
  sessaoId: string,
  exercicioId: string,
  tipo: TipoSerie = 'valida',
  agora: Date = SEGUNDA,
): Promise<Serie> {
  return criar(
    db,
    'serie',
    {
      sessao_id: sessaoId,
      exercicio_id: exercicioId,
      tipo,
      peso_kg: 50,
      reps: 8,
      rir: tipo === 'valida' ? 2 : null,
      feita_em: agora.toISOString(),
    },
    agora,
  );
}
