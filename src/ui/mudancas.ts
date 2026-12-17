/**
 * Aviso de "algo foi gravado": um contador global. Quem lê dados (useLeitura)
 * lê de novo quando o contador muda; quem grava (useGravar) avisa depois.
 */
import { useSyncExternalStore } from 'react';

let versao = 0;
const ouvintes = new Set<() => void>();

/** Chame depois de gravar no banco: as telas abertas leem de novo. */
export function avisarMudanca(): void {
  versao += 1;
  for (const ouvinte of [...ouvintes]) ouvinte();
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/** Número que muda a cada `avisarMudanca()`. */
export function useVersaoDados(): number {
  return useSyncExternalStore(assinar, () => versao);
}
