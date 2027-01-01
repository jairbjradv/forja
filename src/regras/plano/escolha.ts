/** Qual exercício da lista curada entra, pelo nível do treino e pelo equipamento preferido. */
import type { EntradaCatalogo } from '../../catalogo/converter';
import type { Equipamento, GrupoMuscular, NivelPlano, PreferenciaEquipamento } from '../../dados/tipos';
import { PADROES, type Padrao } from './curada';

export interface Opcao {
  readonly entrada: EntradaCatalogo;
  readonly nivel: NivelPlano;
}

const LIVRES: readonly Equipamento[] = ['halter', 'barra', 'peso_corporal'];
const APARELHOS: readonly Equipamento[] = ['maquina', 'polia', 'smith'];

/** 0 = é do tipo preferido; quanto maior, mais longe da preferência. */
export function distanciaDoEquipamento(preferencia: PreferenciaEquipamento, equipamento: Equipamento): number {
  switch (preferencia) {
    case 'tanto_faz':
      return 0;
    case 'maquina':
      return APARELHOS.includes(equipamento) ? 0 : 1;
    case 'livre':
      return LIVRES.includes(equipamento) ? 0 : 1;
    case 'barra':
      if (equipamento === 'barra') return 0;
      return LIVRES.includes(equipamento) || equipamento === 'smith' ? 1 : 2;
  }
}

/** As opções de um padrão que existem no catálogo recebido, com o nível de cada uma. */
export function opcoesDoPadrao(padrao: Padrao, porId: ReadonlyMap<string, EntradaCatalogo>): Opcao[] {
  return padrao.niveis.flatMap((ids, i) =>
    ids.flatMap((id) => {
      const entrada = porId.get(id);
      return entrada === undefined ? [] : [{ entrada, nivel: (i + 1) as NivelPlano }];
    }),
  );
}

/**
 * Opções em ordem de escolha: primeiro o equipamento preferido, depois o nível mais
 * próximo (empate: o mais fácil) e, para músculo em foco, o exercício mais estável.
 */
export function ordenarOpcoes(
  opcoes: readonly Opcao[],
  nivel: NivelPlano,
  preferencia: PreferenciaEquipamento,
  emFoco: boolean,
): Opcao[] {
  const chave = (o: Opcao): number =>
    distanciaDoEquipamento(preferencia, o.entrada.q) * 1000 +
    Math.abs(o.nivel - nivel) * 100 +
    (emFoco && o.entrada.s !== 'alta' ? 10 : 0) +
    (o.nivel > nivel ? 1 : 0);
  return [...opcoes].sort((a, b) => chave(a) - chave(b));
}

/** Os leg press do catálogo: uma sessão leva no máximo um. */
export const LEG_PRESS: readonly string[] = ['f131', 'f132', 'f144', 'f146', 'f181'];

/** `id` seria o segundo leg press ao lado dos exercícios `outros`. */
export function repeteLegPress(id: string, outros: Iterable<string>): boolean {
  return LEG_PRESS.includes(id) && [...outros].some((outro) => LEG_PRESS.includes(outro));
}

export interface PosicaoNaLista {
  readonly musculo: GrupoMuscular;
  readonly padrao: Padrao;
  readonly nivel: NivelPlano;
}

/** Onde o id está na lista curada, ou null se não está. */
export function acharNaLista(catalogoId: string): PosicaoNaLista | null {
  for (const [musculo, padroes] of Object.entries(PADROES)) {
    for (const padrao of padroes) {
      const i = padrao.niveis.findIndex((ids) => ids.includes(catalogoId));
      if (i >= 0) return { musculo: musculo as GrupoMuscular, padrao, nivel: (i + 1) as NivelPlano };
    }
  }
  return null;
}
