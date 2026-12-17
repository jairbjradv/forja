import { ErroBanco } from '../dados/banco';
import { ErroValidacao } from '../dados/esquema';
import { ErroIntegridade, RegistroDuplicado, RegistroNaoEncontrado } from '../dados/repositorio';

function nomeDoErro(erro: unknown): string | undefined {
  return typeof erro === 'object' && erro !== null && 'name' in erro && typeof erro.name === 'string'
    ? erro.name
    : undefined;
}

/**
 * Mensagem em português para mostrar à pessoa. `acao` completa o texto genérico:
 * "Não foi possível {acao}. Tente de novo." (ex.: "registrar a série").
 */
export function mensagemDoErro(erro: unknown, acao: string): string {
  if (erro instanceof ErroBanco || erro instanceof ErroIntegridade) return erro.message;
  if (erro instanceof ErroValidacao) return `Dado inválido. ${erro.message}`;
  if (erro instanceof RegistroNaoEncontrado) return 'Não encontrei este registro. Ele pode ter sido removido.';
  if (erro instanceof RegistroDuplicado) return 'Este registro já existe.';
  switch (nomeDoErro(erro)) {
    case 'QuotaExceededError':
      return 'Não há espaço livre no aparelho para gravar os dados. Libere espaço e tente de novo.';
    case 'VersionError':
      return 'Os dados deste aparelho são de uma versão mais nova do Forja. Feche e abra o app para atualizar.';
    default:
      return `Não foi possível ${acao}. Tente de novo.`;
  }
}
