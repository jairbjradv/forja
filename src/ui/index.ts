/** API pública da fundação de interface (telas importam daqui: `from '../../ui'`). */
export { BarraProgresso } from './BarraProgresso';
export { Botao, type VarianteBotao } from './Botao';
export { CabecalhoTela } from './CabecalhoTela';
export { Carregando } from './Carregando';
export { Cartao } from './Cartao';
export { ContextoDados, type ValorContextoDados } from './contexto';
export { useAgora, useGravar, useLeitura, useUsarBanco, type Leitura } from './dados';
export { Desenho } from './Desenho';
export { DialogoConfirmacao } from './DialogoConfirmacao';
export { mensagemDoErro } from './erros';
export { Link } from './Link';
export { MensagemStatus } from './MensagemStatus';
export { OpcoesRadio, type Opcao } from './OpcoesRadio';
export { avisarMudanca, useVersaoDados } from './mudancas';
export { NaoEncontrado } from './NaoEncontrado';
export { ProvedorDados } from './ProvedorDados';
export {
  DIA_SEMANA_ABREV,
  DIA_SEMANA_LONGO,
  ROTULO_EQUIPAMENTO,
  ROTULO_MUSCULO,
  iniciais,
  rotuloDias,
  dataCurta,
} from './rotulos';
export { navegar, segmento, useCaminho, voltar, type Parametros, type Rota } from './caminhos';
export { Stepper } from './Stepper';
