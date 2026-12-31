/** Maior volume em que progrediu (MVR) de quem já está no topo da faixa: não há o que aceitar, só registrar. */
import { GRUPOS_MUSCULARES } from '../dados/tipos';
import { avaliarAlertas, avaliarVolume, dadosParaNivel, prioridadeDe, type DadosPrioridade } from '../regras/fadiga';
import type { Recuperacao } from './leitura';

export function mvrsNoTopo({ historico, musculo_prioridade }: Recuperacao, agora: Date): DadosPrioridade[] {
  if (historico === null) return [];
  const agoraMs = agora.getTime();
  const alertas = avaliarAlertas(historico, agoraMs);
  return GRUPOS_MUSCULARES.flatMap((musculo) => {
    const atual = prioridadeDe(musculo, musculo_prioridade);
    const avaliacao = avaliarVolume(historico, atual, agoraMs, alertas);
    if (avaliacao?.motivo !== 'topo_da_faixa' || avaliacao.mvr === atual.mvr) return [];
    return [{ ...dadosParaNivel(atual, atual.nivel), mvr: avaliacao.mvr }];
  });
}
