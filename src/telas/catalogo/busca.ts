/** Busca no catálogo: por nome em português ou inglês, sem acento e sem diferença de maiúsculas. */
import type { EntradaCatalogo } from '../../catalogo/converter';
import { regiaoDoMusculo, type Regiao } from './regioes';

/** Resultados mostrados de cada vez (o catálogo tem milhares; a lista não pode pesar no celular). */
export const RESULTADOS_POR_VEZ = 50;

/** Minúsculas, sem acento e com espaços simples ("Agachamento  Búlgaro" → "agachamento bulgaro"). */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ItemIndice {
  readonly entrada: EntradaCatalogo;
  readonly nomePt: string;
  /** Nome em português e em inglês, já normalizados. */
  readonly texto: string;
  readonly regiao: Regiao | null;
}

/** Normaliza o catálogo uma vez; a busca de cada tecla só compara textos prontos. */
export function criarIndice(catalogo: readonly EntradaCatalogo[]): readonly ItemIndice[] {
  return catalogo.map((entrada) => {
    const nomePt = normalizar(entrada.p);
    return { entrada, nomePt, texto: `${nomePt} ${normalizar(entrada.e)}`, regiao: regiaoDoMusculo(entrada.m) };
  });
}

/**
 * Itens cujo nome (pt ou en) contém todas as palavras digitadas, na região escolhida
 * (`null` = todas). Quem começa pelo que foi digitado vem primeiro; fora isso vale a
 * ordem do catálogo.
 */
export function buscar(indice: readonly ItemIndice[], termo: string, regiao: Regiao | null): readonly EntradaCatalogo[] {
  const palavras = normalizar(termo).split(' ').filter(Boolean);
  const frase = palavras.join(' ');
  const comeco: EntradaCatalogo[] = [];
  const resto: EntradaCatalogo[] = [];
  for (const item of indice) {
    if (regiao !== null && item.regiao !== regiao) continue;
    if (!palavras.every((p) => item.texto.includes(p))) continue;
    (frase !== '' && item.nomePt.startsWith(frase) ? comeco : resto).push(item.entrada);
  }
  return comeco.length === 0 ? resto : [...comeco, ...resto];
}
