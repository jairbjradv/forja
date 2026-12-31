import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { ESQUEMAS, ErroValidacao, MAX_NOME, MAX_OBSERVACAO, criarContexto } from '../../dados/esquema';
import { listarAtivos, obter } from '../../dados/repositorio';
import type { DiaSemana, Treino } from '../../dados/tipos';
import {
  Botao,
  Carregando,
  Cartao,
  DIA_SEMANA_ABREV,
  DIA_SEMANA_LONGO,
  DialogoConfirmacao,
  MensagemStatus,
  mensagemDoErro,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import {
  DIAS_NA_ORDEM,
  NOMES_SUGERIDOS,
  NomeDeTreinoEmUso,
  chaveDoNome,
  excluirTreino,
  salvarTreino,
} from './gerenciar';
import './treino-form.css';

interface DadosFormulario {
  /** undefined = criando; null = o treino pedido não existe (mais); senão, o treino em edição. */
  readonly treino: Treino | null | undefined;
  /** Chaves (ver `chaveDoNome`) dos nomes dos OUTROS treinos ativos. */
  readonly nomesEmUso: readonly string[];
}

async function lerFormulario(db: IDBDatabase, treinoId: string | undefined): Promise<DadosFormulario> {
  const [ativos, existente] = await Promise.all([
    listarAtivos(db, 'treino'),
    treinoId === undefined ? Promise.resolve(undefined) : obter(db, 'treino', treinoId),
  ]);
  const treino = treinoId === undefined ? undefined : existente === undefined || existente.excluido ? null : existente;
  return {
    treino,
    nomesEmUso: ativos.filter((t) => t.id !== treinoId).map((t) => chaveDoNome(t.nome)),
  };
}

/** Confere o nome; devolve o nome pronto (NFC) ou o texto do erro. */
function conferirNome(bruto: string, agora: Date): { readonly nome: string } | { readonly erro: string } {
  const nome = bruto.trim();
  if (nome === '') return { erro: 'Digite o nome do treino.' };
  if (nome.length > MAX_NOME) {
    return { erro: `O nome pode ter até ${String(MAX_NOME)} caracteres (este tem ${String(nome.length)}).` };
  }
  try {
    return { nome: ESQUEMAS.treino.nome(nome, 'nome', criarContexto(agora)) };
  } catch (erro) {
    if (erro instanceof ErroValidacao) {
      return { erro: 'O nome tem caracteres que não podem ser usados. Use letras, números e pontuação comuns.' };
    }
    throw erro;
  }
}

interface CamposProps {
  readonly dados: DadosFormulario;
  readonly aoSalvar: (treinoId: string) => void;
  readonly aoExcluir: () => void;
}

function Campos({ dados, aoSalvar, aoExcluir }: CamposProps) {
  const agora = useAgora();
  const gravar = useGravar();
  const idBase = useId();
  const editando = dados.treino !== undefined && dados.treino !== null;
  const [nome, setNome] = useState(dados.treino?.nome ?? '');
  const [dias, setDias] = useState<ReadonlySet<DiaSemana>>(new Set(dados.treino?.dias_semana ?? []));
  const [observacao, setObservacao] = useState(dados.treino?.observacao ?? '');
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });
  const [ocupado, setOcupado] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  // Id do treino novo, gerado uma vez: repetir o salvar (toque de novo, conexão refeita) atualiza o mesmo registro.
  const [idNovo] = useState(() => crypto.randomUUID());
  const nomeRef = useRef<HTMLInputElement>(null);
  const idNome = `${idBase}-nome`;

  function alternarDia(dia: DiaSemana): void {
    setDias((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(dia)) novo.add(dia);
      return novo;
    });
  }

  function recusar(texto: string): void {
    setErroNome(texto);
    setMensagem({ texto: 'Há 1 campo para corrigir: Nome.', erro: true });
    nomeRef.current?.focus();
  }

  async function aoEnviar(evento: SyntheticEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    const conferido = conferirNome(nome, agora());
    if ('erro' in conferido) {
      recusar(conferido.erro);
      return;
    }
    if (dados.nomesEmUso.includes(chaveDoNome(conferido.nome))) {
      recusar('Já existe um treino com este nome. Escolha outro nome.');
      return;
    }
    setErroNome(null);
    setMensagem({ texto: '', erro: false });
    setOcupado(true);
    try {
      const id = await gravar((db) =>
        salvarTreino(
          db,
          {
            treinoId: dados.treino?.id ?? idNovo,
            novo: !editando,
            nome: conferido.nome,
            dias: DIAS_NA_ORDEM.filter((d) => dias.has(d)),
            observacao,
          },
          agora(),
        ),
      );
      aoSalvar(id);
    } catch (erro) {
      setOcupado(false);
      if (erro instanceof NomeDeTreinoEmUso) recusar('Já existe um treino com este nome. Escolha outro nome.');
      else if (erro instanceof ErroValidacao) {
        setMensagem({ texto: 'As observações têm caracteres que não podem ser usados.', erro: true });
      } else setMensagem({ texto: mensagemDoErro(erro, 'salvar o treino'), erro: true });
    }
  }

  async function confirmarExclusao(id: string): Promise<void> {
    setOcupado(true);
    try {
      await gravar((db) => excluirTreino(db, id, agora()));
      aoExcluir();
    } catch (erro) {
      setOcupado(false);
      setExcluindo(false);
      setMensagem({ texto: mensagemDoErro(erro, 'excluir o treino'), erro: true });
    }
  }

  const chaveAtual = chaveDoNome(nome);

  return (
    <form
      className="treino-form"
      noValidate
      onSubmit={(evento) => {
        void aoEnviar(evento);
      }}
    >
      <Cartao>
        <div className="treino-form__campo">
          <label htmlFor={idNome} className="treino-form__rotulo">
            Nome do treino
          </label>
          <input
            ref={nomeRef}
            id={idNome}
            className="treino-form__entrada"
            type="text"
            autoComplete="off"
            maxLength={MAX_NOME * 2}
            value={nome}
            required
            aria-required="true"
            aria-invalid={erroNome !== null}
            aria-describedby={`${idNome}-ajuda${erroNome === null ? '' : ` ${idNome}-erro`}`}
            onChange={(evento) => {
              setNome(evento.currentTarget.value);
              setErroNome(null);
            }}
          />
          <p id={`${idNome}-ajuda`} className="treino-form__ajuda">
            Escreva do seu jeito ou toque em uma sugestão.
          </p>
          {erroNome !== null && (
            <p id={`${idNome}-erro`} className="treino-form__erro">
              {erroNome}
            </p>
          )}
        </div>
        <ul className="treino-form__sugestoes" aria-label="Sugestões de nome">
          {NOMES_SUGERIDOS.map((sugestao) => {
            const chave = chaveDoNome(sugestao);
            const emUso = dados.nomesEmUso.includes(chave);
            return (
              <li key={sugestao}>
                <button
                  type="button"
                  className="treino-form__sugestao"
                  disabled={emUso}
                  aria-pressed={chave === chaveAtual}
                  aria-label={emUso ? `${sugestao} (já existe)` : sugestao}
                  onClick={() => {
                    setNome(sugestao);
                    setErroNome(null);
                  }}
                >
                  {sugestao}
                </button>
              </li>
            );
          })}
        </ul>
      </Cartao>

      <Cartao>
        <fieldset className="treino-form__grupo">
          <legend className="treino-form__rotulo">Dias da semana (opcional)</legend>
          <p className="treino-form__ajuda">
            Marque os dias em que você costuma fazer este treino. O Início usa isso para mostrar o treino de hoje.
          </p>
          <div className="treino-form__dias">
            {DIAS_NA_ORDEM.map((dia) => (
              <label key={dia} className="treino-form__dia">
                <input
                  type="checkbox"
                  checked={dias.has(dia)}
                  aria-label={DIA_SEMANA_LONGO[dia] ?? ''}
                  onChange={() => {
                    alternarDia(dia);
                  }}
                />
                <span aria-hidden="true">{DIA_SEMANA_ABREV[dia]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Cartao>

      <Cartao>
        <div className="treino-form__campo">
          <label htmlFor={`${idBase}-obs`} className="treino-form__rotulo">
            Regras e observações (opcional)
          </label>
          <textarea
            id={`${idBase}-obs`}
            className="treino-form__entrada treino-form__texto-longo"
            rows={4}
            maxLength={MAX_OBSERVACAO}
            value={observacao}
            placeholder="Ex.: 1 a 2 séries preparatórias antes de cada exercício pesado."
            onChange={(evento) => {
              setObservacao(evento.currentTarget.value);
            }}
          />
        </div>
      </Cartao>

      <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />

      <div className="treino-form__acoes">
        <Botao type="submit" variante="primario" bloco disabled={ocupado}>
          {editando ? 'Salvar alterações' : 'Criar treino'}
        </Botao>
        {dados.treino !== undefined && dados.treino !== null && (
          <Botao
            variante="texto-perigo"
            bloco
            disabled={ocupado}
            onClick={() => {
              setExcluindo(true);
            }}
          >
            Excluir treino
          </Botao>
        )}
      </div>

      {excluindo && dados.treino !== undefined && dados.treino !== null && (
        <DialogoConfirmacao
          titulo="Excluir este treino?"
          rotuloConfirmar="Excluir"
          perigo
          ocupado={ocupado}
          onConfirmar={() => {
            void confirmarExclusao(dados.treino?.id ?? '');
          }}
          onCancelar={() => {
            setExcluindo(false);
          }}
        >
          <p>
            {dados.treino.nome} some da lista, junto com a lista de exercícios dele. Os exercícios e as séries já
            registradas continuam guardados no histórico.
          </p>
        </DialogoConfirmacao>
      )}
    </form>
  );
}

interface Props {
  /** Presente = editar este treino; ausente = criar. */
  readonly treinoId?: string | undefined;
  /** Depois de salvar (recebe o id do treino). */
  readonly aoSalvar: (treinoId: string) => void;
  /** Depois de excluir (só em edição). */
  readonly aoExcluir: () => void;
}

/** Formulário de treino: nome (com sugestões), dias da semana e observações. */
export function FormularioTreino({ treinoId, aoSalvar, aoExcluir }: Props) {
  const leitura = useLeitura(`formulario-treino:${treinoId ?? 'novo'}`, (db) => lerFormulario(db, treinoId));
  // Guarda a primeira leitura: depois de salvar ou excluir o formulário não pisca nem some.
  const [dados, setDados] = useState<DadosFormulario | null>(null);
  if (dados === null && leitura.estado === 'pronto') setDados(leitura.dados);

  if (dados === null) {
    return leitura.estado === 'erro' ? <MensagemStatus erro mensagem={leitura.mensagem} /> : <Carregando />;
  }
  if (dados.treino === null) {
    return <p className="texto-suave">Este treino não existe mais. Volte ao início e escolha outro.</p>;
  }
  return <Campos dados={dados} aoSalvar={aoSalvar} aoExcluir={aoExcluir} />;
}
