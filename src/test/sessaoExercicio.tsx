// Ajudantes SÓ dos testes das telas de exercício e check-in (relógio que anda e histórico).
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { UsarBanco } from '../dados/banco';
import { criar } from '../dados/repositorio';
import type { Serie, Sessao, TipoSerie } from '../dados/tipos';
import { idTreinoSemente, semearTreinos } from '../semente/treinos';
import { finalizarSessao, iniciarSessao } from '../sessao/sessao';
import { bancoDeTeste } from './dados';
import { SEGUNDA } from './ui';
import { ProvedorDados } from '../ui/ProvedorDados';
import { exercicioNoTreino } from './treinos';

export const UPPER_A = idTreinoSemente(0);

/** Relógio de teste: só anda quando o teste manda (`avancar`). */
export function criarRelogio(inicio: Date = SEGUNDA) {
  let ms = inicio.getTime();
  return {
    agora: (): Date => new Date(ms),
    avancar(segundos: number): void {
      ms += segundos * 1000;
    },
    ms: (): number => ms,
  };
}
export type Relogio = ReturnType<typeof criarRelogio>;

/** Desenha dentro do ProvedorDados com banco e relógio dados. */
export function renderizarCom(
  elemento: ReactNode,
  banco: IDBDatabase,
  relogio: Relogio,
  usar: UsarBanco = (acao) => acao(banco),
) {
  window.location.hash = '';
  return render(
    <ProvedorDados usar={usar} agora={relogio.agora}>
      {elemento}
    </ProvedorDados>,
  );
}

/** Banco com os treinos da semente e um exercício (incremento 2,5 kg) no Upper A. */
export async function bancoComExercicio(planejadas = 3) {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  const { exercicio } = await exercicioNoTreino(banco, UPPER_A, 'Cadeira extensora', { planejadas });
  return { banco, exercicio };
}

export function comecarTreino(
  banco: IDBDatabase,
  { energia = 3, reduzir = false }: { energia?: 1 | 2 | 3 | 4 | 5; reduzir?: boolean } = {},
  agora: Date = SEGUNDA,
): Promise<Sessao> {
  return iniciarSessao(banco, { treinoId: UPPER_A, energia, reduzir_5: reduzir, pulou_checkin: false }, agora);
}

/** Um treino anterior, já finalizado, com uma série válida do exercício. */
export async function treinoAnterior(
  banco: IDBDatabase,
  exercicioId: string,
  carga: { peso: number; reps: number },
  diasAtras = 3,
): Promise<Sessao> {
  const inicio = new Date(SEGUNDA.getTime() - diasAtras * 24 * 60 * 60 * 1000);
  const sessao = await comecarTreino(banco, {}, inicio);
  await registrar(banco, sessao.id, exercicioId, { peso: carga.peso, reps: carga.reps, em: new Date(inicio.getTime() + 600_000) });
  await finalizarSessao(banco, sessao.id, new Date(inicio.getTime() + 3_600_000));
  return sessao;
}

export function registrar(
  banco: IDBDatabase,
  sessaoId: string,
  exercicioId: string,
  { tipo = 'valida', peso, reps, em = SEGUNDA }: { tipo?: TipoSerie; peso: number; reps: number; em?: Date },
): Promise<Serie> {
  return criar(
    banco,
    'serie',
    {
      sessao_id: sessaoId,
      exercicio_id: exercicioId,
      tipo,
      peso_kg: peso,
      reps,
      rir: tipo === 'valida' ? 2 : null,
      feita_em: em.toISOString(),
    },
    em,
  );
}

/** Grava um registro direto na store, sem validar (simula dado corrompido). */
export function gravarBruto(banco: IDBDatabase, tabela: string, registro: object): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const tx = banco.transaction(tabela, 'readwrite');
    tx.objectStore(tabela).put(registro);
    tx.oncomplete = () => {
      resolver();
    };
    tx.onerror = () => {
      rejeitar(tx.error ?? new Error('falha ao gravar'));
    };
  });
}
