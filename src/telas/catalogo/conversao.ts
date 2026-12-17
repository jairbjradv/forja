/** Do catálogo e das regras do cadastro para os valores de um exercício. */
import type { EntradaCatalogo } from '../../catalogo/converter';
import { MAX_NOME } from '../../dados/esquema';
import type { Equipamento, Estabilidade, MusculoExercicio } from '../../dados/tipos';

/** Equipamentos oferecidos no cadastro (ESCOPO 4.5). `outros` só aparece se já for o valor. */
export const EQUIPAMENTOS_CADASTRO: readonly Equipamento[] = ['maquina', 'polia', 'smith', 'barra', 'halter', 'peso_corporal'];

/** Máquina, polia e Smith = alta; barra, halter e peso do corpo = média. */
export function estabilidadeSugerida(equipamento: Equipamento): Estabilidade {
  return equipamento === 'maquina' || equipamento === 'polia' || equipamento === 'smith' ? 'alta' : 'media';
}

/** Passo dos botões +/−: 2,5 kg; halter 2 kg. */
export function incrementoPadrao(equipamento: Equipamento): number {
  return equipamento === 'halter' ? 2 : 2.5;
}

/** Lê "2,5" ou "2.5"; null se não for um número entre 0,25 e 50 kg (limites do esquema). */
export function lerIncremento(texto: string): number | null {
  const limpo = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(limpo)) return null;
  const n = Number(limpo);
  return Number.isFinite(n) && n >= 0.25 && n <= 50 ? n : null;
}

export interface ValoresExercicio {
  readonly catalogoId: string | null;
  readonly nome: string;
  readonly equipamento: Equipamento;
  readonly estabilidade: Estabilidade;
  readonly incremento: number;
  readonly principais: readonly MusculoExercicio[];
  readonly secundarios: readonly MusculoExercicio[];
}

/** Nome em português que cabe no limite do esquema (corta com "…" os poucos nomes longos). */
export function nomeDoCatalogo(entrada: EntradaCatalogo): string {
  const nome = entrada.p.normalize('NFC').trim();
  if (nome.length <= MAX_NOME) return nome;
  let corte = '';
  for (const letra of nome) {
    if (corte.length + letra.length > MAX_NOME - 1) break;
    corte += letra;
  }
  return `${corte.trimEnd()}…`;
}

/**
 * O exercício que a escolha do catálogo cria. Sem equipamento (mobilidade, cardio)
 * vira "Outros"; sem músculo principal (cardio) vira "Outros", que não conta série.
 */
export function valoresDoCatalogo(entrada: EntradaCatalogo): ValoresExercicio {
  const equipamento = entrada.q ?? 'outros';
  const principal: MusculoExercicio = entrada.m ?? 'outros';
  return {
    catalogoId: entrada.i,
    nome: nomeDoCatalogo(entrada),
    equipamento,
    estabilidade: entrada.s ?? 'media',
    incremento: incrementoPadrao(equipamento),
    principais: [principal],
    secundarios: entrada.x.filter((m) => m !== principal),
  };
}
