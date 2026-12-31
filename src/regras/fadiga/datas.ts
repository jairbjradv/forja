/** Contas com dias e semanas do calendário local (fuso do aparelho). */
import { DIA_MS } from './parametros';

/** Número do dia local: a diferença entre dois é a quantidade de dias do calendário. */
export function diaLocal(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DIA_MS;
}

/** Segunda-feira, 00:00 local, da semana de `ms` (ou de `semanas` semanas depois; negativo = antes). */
export function inicioDaSemana(ms: number, semanas = 0): number {
  const d = new Date(ms);
  const desdeSegunda = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - desdeSegunda + 7 * semanas).getTime();
}
