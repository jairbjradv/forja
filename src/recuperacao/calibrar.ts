/** O que mudar na calibração de cada músculo ao finalizar uma sessão. */
import { GRUPOS_MUSCULARES } from '../dados/tipos';
import { aplicarSinal, calibracaoInicial, meiaVidaDe, sinalDaSessao, type DadosCalibracao } from '../regras/fadiga';
import type { Recuperacao } from './leitura';

/**
 * Chamar UMA vez por sessão, na mesma transação que a encerra. Devolve só os músculos
 * cujo registro muda. Data corrompida: nada (ou pula o músculo).
 */
export function calibracoesDaSessao(dados: Recuperacao, sessaoId: string, agora: Date): DadosCalibracao[] {
  const { historico, calibracao_musculo } = dados;
  if (historico === null) return [];
  return GRUPOS_MUSCULARES.flatMap((musculo) => {
    const registro = calibracao_musculo.find((c) => c.musculo === musculo && !c.excluido);
    const { meia_vida_h, ultimo_ajuste_em, sinais_pendentes } = registro ?? calibracaoInicial(musculo);
    const atual: DadosCalibracao = { musculo, meia_vida_h, ultimo_ajuste_em, sinais_pendentes };
    try {
      const sinal = sinalDaSessao(historico, sessaoId, musculo, meiaVidaDe(musculo, calibracao_musculo));
      const novo = aplicarSinal(atual, sinal, agora.getTime());
      return JSON.stringify(novo) === JSON.stringify(atual) ? [] : [novo];
    } catch (erro) {
      if (erro instanceof RangeError) return [];
      throw erro;
    }
  });
}
