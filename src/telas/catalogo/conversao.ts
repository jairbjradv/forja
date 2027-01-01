/** Do catálogo e das regras do cadastro para os valores de um exercício. */
import type { EntradaCatalogo } from '../../catalogo/converter';
import { MAX_NOME } from '../../dados/esquema';
import type { Equipamento, Estabilidade, Exercicio, MusculoExercicio } from '../../dados/tipos';
import { normalizar } from './busca';

/** Equipamentos oferecidos no cadastro (ESCOPO 4.5). `outros` só aparece se já for o valor. */
export const EQUIPAMENTOS_CADASTRO: readonly Equipamento[] = ['maquina', 'polia', 'smith', 'barra', 'halter', 'peso_corporal'];

/** Máquina, polia e Smith = alta; barra, halter e peso do corpo = média. */
export function estabilidadeSugerida(equipamento: Equipamento): Estabilidade {
  return equipamento === 'maquina' || equipamento === 'polia' || equipamento === 'smith' ? 'alta' : 'media';
}

/** Passo dos botões +/− de um exercício novo (decisão do dono: 2 kg para todos). */
export const INCREMENTO_PADRAO_KG = 2;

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

/** O exercício que a escolha do catálogo cria. */
export function valoresDoCatalogo(entrada: EntradaCatalogo): ValoresExercicio {
  return {
    catalogoId: entrada.i,
    nome: nomeDoCatalogo(entrada),
    equipamento: entrada.q,
    estabilidade: entrada.s,
    incremento: INCREMENTO_PADRAO_KG,
    principais: [entrada.m],
    secundarios: entrada.x.filter((m) => m !== entrada.m),
  };
}

/**
 * Item do catálogo que representa o exercício na tela (para o desenho): o do `catalogo_id`
 * dele ou, se o id não é deste catálogo, o de mesmo nome. Só exibição: nada é gravado.
 */
export function idNoCatalogo(
  catalogo: readonly EntradaCatalogo[],
  exercicio: Pick<Exercicio, 'catalogo_id' | 'nome'>,
): string | null {
  const nome = normalizar(exercicio.nome);
  const entrada =
    catalogo.find((e) => e.i === exercicio.catalogo_id) ?? catalogo.find((e) => normalizar(nomeDoCatalogo(e)) === nome);
  return entrada?.i ?? null;
}
