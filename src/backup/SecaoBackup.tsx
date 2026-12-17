import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { ErroBanco, comBanco, type UsarBanco } from '../dados/banco';
import { ErroValidacao } from '../dados/esquema';
import { ErroIntegridade, contarAtivos, pertoDoLimite, type UsoDaTabela } from '../dados/repositorio';
import type { NomeTabela } from '../dados/tipos';
import { entregarArquivo, podeCompartilhar, prepararBackup, registrarBackup, type BackupPreparado } from './exportar';
import { juntar, lerArquivo, substituirTudo } from './importar';
import { ROTULOS, nomeDaTabela, resumirBackup, type ResumoBackup } from './resumo';
import { analisarBackup, type BackupValidado } from './validar';

const formatoDataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
const formatoHora = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' });
const formatoNumero = new Intl.NumberFormat('pt-BR');

const MENSAGENS_ENTREGA = {
  compartilhado: 'Backup exportado.',
  baixado: 'Backup baixado. Guarde o arquivo em um lugar seguro.',
  cancelado: 'Exportação cancelada. O backup continua pronto para compartilhar.',
} as const;

interface Revisao {
  readonly backup: BackupValidado;
  readonly resumo: ResumoBackup;
}

function nomeDoErro(erro: unknown): string | undefined {
  return typeof erro === 'object' && erro !== null && 'name' in erro && typeof erro.name === 'string'
    ? erro.name
    : undefined;
}

/** Mensagem em português para cada tipo de falha conhecido. */
function mensagemDeErro(erro: unknown, acao: string): string {
  if (erro instanceof ErroValidacao) return `Backup inválido. ${erro.message}`;
  if (erro instanceof ErroBanco || erro instanceof ErroIntegridade) return erro.message;
  switch (nomeDoErro(erro)) {
    case 'QuotaExceededError':
      return 'Não há espaço livre no aparelho para gravar os dados. Libere espaço e tente de novo.';
    case 'VersionError':
      return 'Os dados deste aparelho são de uma versão mais nova do Forja. Feche e abra o app para atualizar.';
    default:
      return `Não foi possível ${acao}. Tente de novo.`;
  }
}

/**
 * Seção mínima de Backup (a tela completa de Ajustes vem depois):
 * - exportar em dois toques (preparar o arquivo; compartilhar ou baixar);
 * - importar: escolher o arquivo, conferir o resumo e aplicar com Juntar ou
 *   Substituir tudo (este pede uma segunda confirmação com as contagens).
 */
export function SecaoBackup({ usar = comBanco }: { readonly usar?: UsarBanco }) {
  const idTitulo = useId();
  const idArquivo = useId();
  const idConfirmacao = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const tituloConfirmacao = useRef<HTMLHeadingElement>(null);
  const botaoSubstituir = useRef<HTMLButtonElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [preparado, setPreparado] = useState<BackupPreparado | null>(null);
  const [revisao, setRevisao] = useState<Revisao | null>(null);
  const [noAparelho, setNoAparelho] = useState<Record<NomeTabela, number> | null>(null);
  const [perto, setPerto] = useState<readonly UsoDaTabela[]>([]);

  // Ao abrir a confirmação, o foco vai para ela.
  useEffect(() => {
    if (noAparelho !== null) tituloConfirmacao.current?.focus();
  }, [noAparelho]);

  async function executar(acao: () => Promise<string>, descricao: string): Promise<void> {
    setOcupado(true);
    try {
      setMensagem(await acao());
    } catch (erro) {
      setMensagem(mensagemDeErro(erro, descricao));
    } finally {
      setOcupado(false);
    }
  }

  /** Atualiza o aviso de tabelas perto do limite. É só um aviso: falhar aqui não atrapalha a ação. */
  async function conferirLimites(): Promise<void> {
    try {
      setPerto(await usar((db) => pertoDoLimite(db)));
    } catch {
      // Sem aviso desta vez; a próxima ação confere de novo.
    }
  }

  /** Fecha a importação e devolve o foco ao título da seção. */
  function encerrarImportacao(): void {
    setRevisao(null);
    setNoAparelho(null);
    titulo.current?.focus();
  }

  function preparar(): void {
    void executar(async () => {
      setPreparado(await usar((db) => prepararBackup(db)));
      await conferirLimites();
      return 'Backup pronto. Toque no botão abaixo para salvar o arquivo.';
    }, 'preparar o backup');
  }

  function entregar(backup: BackupPreparado): void {
    // Chamado direto no toque, sem nada esperado antes (ver exportar.ts).
    const entrega = entregarArquivo(backup.arquivo);
    void executar(async () => {
      const resultado = await entrega;
      if (resultado === 'cancelado') return MENSAGENS_ENTREGA.cancelado;
      setPreparado(null);
      try {
        await usar((db) => registrarBackup(db, backup.exportado_em));
      } catch {
        return 'Backup exportado, mas não consegui registrar a data do backup.';
      }
      return MENSAGENS_ENTREGA[resultado];
    }, 'exportar o backup');
  }

  function escolherArquivo(evento: ChangeEvent<HTMLInputElement>): void {
    const campo = evento.currentTarget;
    const arquivo = campo.files?.[0];
    campo.value = ''; // permite escolher o mesmo arquivo de novo
    if (arquivo === undefined) return;
    setRevisao(null);
    setNoAparelho(null);
    void executar(async () => {
      const backup = analisarBackup(await lerArquivo(arquivo), new Date());
      setRevisao({ backup, resumo: resumirBackup(backup) });
      return 'Confira o resumo e escolha como importar.';
    }, 'ler o arquivo');
  }

  function pedirConfirmacao(): void {
    void executar(async () => {
      setNoAparelho(await usar(contarAtivos));
      return 'Confirme: Substituir tudo apaga os dados deste aparelho.';
    }, 'ler os dados do aparelho');
  }

  function aplicar(revisaoAtual: Revisao, modo: 'substituir' | 'juntar'): void {
    // Um backup preparado antes da importação ficaria com dados velhos.
    setPreparado(null);
    void executar(async () => {
      if (modo === 'substituir') {
        await usar((db) => substituirTudo(db, revisaoAtual.backup));
        encerrarImportacao();
        await conferirLimites();
        return 'Backup carregado: os dados deste aparelho foram substituídos.';
      }
      const gravados = await usar((db) => juntar(db, revisaoAtual.backup));
      encerrarImportacao();
      await conferirLimites();
      return `Backup juntado: ${String(gravados)} registro(s) atualizado(s).`;
    }, 'importar o backup');
  }

  return (
    <section className="backup" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} ref={titulo} tabIndex={-1} className="backup__titulo">
        Backup
      </h2>
      <div className="backup__acoes">
        <button type="button" className="botao botao--primario" onClick={preparar} disabled={ocupado}>
          Preparar backup
        </button>
        {preparado !== null && (
          <button
            type="button"
            className="botao botao--primario"
            onClick={() => {
              entregar(preparado);
            }}
            disabled={ocupado}
          >
            {podeCompartilhar(preparado.arquivo) ? 'Compartilhar backup' : 'Baixar backup'}
          </button>
        )}
        {preparado !== null && (
          <p className="backup__preparado">
            Backup preparado às {formatoHora.format(new Date(preparado.exportado_em))}. Edições feitas depois
            disso não entram nele; prepare de novo se precisar.
          </p>
        )}
        <label htmlFor={idArquivo} className="backup__rotulo">
          Importar backup (arquivo .json)
        </label>
        <input
          id={idArquivo}
          type="file"
          accept="application/json,.json"
          onChange={escolherArquivo}
          disabled={ocupado}
        />
      </div>

      {perto.length > 0 && (
        <p className="backup__aviso">
          Perto do limite de registros:{' '}
          {perto
            .map((uso) => `${nomeDaTabela(uso.tabela)} ${formatoNumero.format(uso.usados)} de ${formatoNumero.format(uso.maximo)}`)
            .join('; ')}
          . Os excluídos também contam.
        </p>
      )}

      {revisao !== null && noAparelho === null && (
        <div className="backup__resumo">
          <h3 className="backup__subtitulo">Resumo do arquivo</h3>
          <dl className="backup__lista">
            <div className="backup__item">
              <dt>Exportado em</dt>
              <dd>{formatoDataHora.format(new Date(revisao.resumo.exportado_em))}</dd>
            </div>
            <div className="backup__item">
              <dt>Último treino</dt>
              <dd>
                {revisao.resumo.ultimo_treino === null
                  ? 'nenhum'
                  : formatoData.format(new Date(revisao.resumo.ultimo_treino))}
              </dd>
            </div>
            {ROTULOS.map(([tabela, rotulo]) => (
              <div key={tabela} className="backup__item">
                <dt>{rotulo}</dt>
                <dd>{revisao.resumo.ativos[tabela]}</dd>
              </div>
            ))}
          </dl>
          <p className="backup__aviso">
            Juntar mantém os dois e, no mesmo registro, fica a edição mais recente. Substituir tudo apaga os
            dados deste aparelho.
          </p>
          <div className="backup__acoes">
            <button
              type="button"
              className="botao"
              onClick={() => {
                aplicar(revisao, 'juntar');
              }}
              disabled={ocupado}
            >
              Juntar
            </button>
            <button type="button" className="botao" ref={botaoSubstituir} onClick={pedirConfirmacao} disabled={ocupado}>
              Substituir tudo
            </button>
            <button
              type="button"
              className="botao"
              onClick={() => {
                encerrarImportacao();
                setMensagem('Importação cancelada.');
              }}
              disabled={ocupado}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {revisao !== null && noAparelho !== null && (
        <div className="backup__resumo" role="group" aria-labelledby={idConfirmacao}>
          <h3 id={idConfirmacao} ref={tituloConfirmacao} tabIndex={-1} className="backup__subtitulo">
            Apagar os dados deste aparelho?
          </h3>
          <p className="backup__aviso">
            Os dados deste aparelho serão apagados e trocados pelos do arquivo. Se quiser guardá-los, volte e
            prepare um backup antes.
          </p>
          <table className="backup__tabela">
            <caption>Registros neste aparelho e no arquivo</caption>
            <thead>
              <tr>
                <th scope="col">Dado</th>
                <th scope="col">Neste aparelho</th>
                <th scope="col">No arquivo</th>
              </tr>
            </thead>
            <tbody>
              {ROTULOS.map(([tabela, rotulo]) => (
                <tr key={tabela}>
                  <th scope="row">{rotulo}</th>
                  <td>{noAparelho[tabela]}</td>
                  <td>{revisao.resumo.ativos[tabela]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="backup__acoes">
            <button
              type="button"
              className="botao botao--perigo"
              onClick={() => {
                aplicar(revisao, 'substituir');
              }}
              disabled={ocupado}
            >
              Apagar e substituir
            </button>
            <button
              type="button"
              className="botao"
              onClick={() => {
                // Renderiza o resumo de volta já aqui, para devolver o foco ao botão.
                flushSync(() => {
                  setNoAparelho(null);
                });
                setMensagem('Substituição cancelada. Nada foi apagado.');
                botaoSubstituir.current?.focus();
              }}
              disabled={ocupado}
            >
              Voltar
            </button>
          </div>
        </div>
      )}

      <p role="status" aria-live="polite" className="backup__mensagem">
        {mensagem}
      </p>
    </section>
  );
}
