/** Registrar, corrigir, excluir e ver em gráfico: serve ao peso corporal e às medidas. */
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { dataLocal } from '../../dados/esquema';
import { excluir } from '../../dados/repositorio';
import {
  Botao,
  Cartao,
  DialogoConfirmacao,
  MensagemStatus,
  mensagemDoErro,
  useAgora,
  useGravar,
} from '../../ui';
import {
  MAX_TIPO_MEDIDA,
  conferirCampos,
  formatarData,
  formatarNumero,
  type Campos,
  type Grandeza,
} from './contas';
import { DataJaRegistrada, salvarMedida, salvarPeso } from './dados';
import { Grafico } from './Grafico';
import './evolucao.css';

export interface Registro {
  readonly id: string;
  readonly data: string;
  readonly valor: number;
  /** null no peso corporal. */
  readonly tipo: string | null;
}

/** Quantos registros a tabela mostra antes de "Mostrar todos". */
const REGISTROS_VISIVEIS = 20;

/** Para o campo de texto: 2 casas, como o formulário aceita (um backup pode trazer mais). */
const paraTexto = (valor: number): string => String(Math.round(valor * 100) / 100).replace('.', ',');

/** O que está no formulário. `data` null = a pessoa não mexeu: vale o dia de hoje. */
type Estado = Omit<Campos, 'data'> & { readonly data: string | null };

/** Estado dos campos de um registro e a gravação (criar, ou corrigir se houver `id`). */
function useFormulario(grandeza: Grandeza, inicial: Estado, id?: string) {
  const agora = useAgora();
  const gravar = useGravar();
  const [estado, setEstado] = useState(inicial);
  const [, redesenhar] = useState(0);
  const campos: Campos = { ...estado, data: estado.data ?? dataLocal(agora()) };

  // O app pode ficar aberto de um dia para o outro: ao voltar, mostra o dia de hoje.
  useEffect(() => {
    const aoVoltar = (): void => {
      redesenhar((n) => n + 1);
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, []);
  const [falha, setFalha] = useState<{ readonly campo: keyof Campos | null; readonly erro: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Trava imediata: dois toques antes de redesenhar não gravam duas vezes.
  const gravando = useRef(false);

  function mudar(campo: keyof Campos, valor: string): void {
    setEstado((atual) => ({ ...atual, [campo]: valor }));
    setFalha(null);
  }

  /** Devolve o que foi gravado (com o tipo como ficou no banco), ou null se não gravou. */
  async function salvar(): Promise<{ readonly tipo: string | null } | null> {
    if (gravando.current) return null;
    const hoje = dataLocal(agora());
    const conferido = conferirCampos({ ...estado, data: estado.data ?? hoje }, grandeza, hoje);
    if ('erro' in conferido) {
      setFalha(conferido);
      return null;
    }
    const { data, valor, tipo } = conferido.dados;
    gravando.current = true;
    setOcupado(true);
    setFalha(null);
    try {
      return await gravar(async (db) => {
        if (tipo === null) {
          await salvarPeso(db, { id, data, kg: valor }, agora());
          return { tipo };
        }
        return { tipo: (await salvarMedida(db, { id, data, tipo, valor }, agora())).tipo };
      });
    } catch (erro) {
      setFalha(
        erro instanceof DataJaRegistrada
          ? { campo: 'data', erro: `Já há um registro em ${formatarData(data)}. Corrija esse registro ou escolha outra data.` }
          : { campo: null, erro: mensagemDoErro(erro, 'salvar o registro') },
      );
      return null;
    } finally {
      gravando.current = false;
      setOcupado(false);
    }
  }

  return { campos, mudar, falha, ocupado, salvar };
}

interface CamposProps {
  readonly grandeza: Grandeza;
  readonly campos: Campos;
  readonly invalido: keyof Campos | null | undefined;
  /** Id da mensagem de erro, ligada ao campo inválido. */
  readonly idErro: string;
  readonly mudar: (campo: keyof Campos, valor: string) => void;
  readonly sugestoes?: readonly string[] | undefined;
}

function CamposDoRegistro({ grandeza, campos, invalido, idErro, mudar, sugestoes }: CamposProps) {
  const agora = useAgora();
  const base = useId();
  return (
    <>
      {campos.tipo !== null && (
        <div className="evo-campo">
          <label htmlFor={`${base}-tipo`}>Medida</label>
          <input
            id={`${base}-tipo`}
            className="evo-entrada"
            type="text"
            autoComplete="off"
            maxLength={MAX_TIPO_MEDIDA}
            placeholder="Ex.: Cintura"
            value={campos.tipo}
            aria-invalid={invalido === 'tipo'}
            aria-describedby={invalido === 'tipo' ? idErro : undefined}
            onChange={(evento) => {
              mudar('tipo', evento.currentTarget.value);
            }}
          />
          {sugestoes !== undefined && (
            <ul className="evo-sugestoes" aria-label="Sugestões de medida">
              {sugestoes.map((sugestao) => (
                <li key={sugestao}>
                  <button
                    type="button"
                    className="evo-sugestao"
                    aria-pressed={sugestao === campos.tipo}
                    onClick={() => {
                      mudar('tipo', sugestao);
                    }}
                  >
                    {sugestao}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="evo-campos">
        <div className="evo-campo">
          <label htmlFor={`${base}-valor`}>
            {campos.tipo === null ? 'Peso' : 'Valor'} ({grandeza.unidade})
          </label>
          <input
            id={`${base}-valor`}
            className="evo-entrada"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={campos.valor}
            aria-invalid={invalido === 'valor'}
            aria-describedby={invalido === 'valor' ? idErro : undefined}
            onChange={(evento) => {
              mudar('valor', evento.currentTarget.value);
            }}
          />
        </div>
        <div className="evo-campo">
          <label htmlFor={`${base}-data`}>Data</label>
          <input
            id={`${base}-data`}
            className="evo-entrada"
            type="date"
            min="2000-01-01"
            max={dataLocal(agora())}
            value={campos.data}
            aria-invalid={invalido === 'data'}
            aria-describedby={invalido === 'data' ? idErro : undefined}
            onChange={(evento) => {
              mudar('data', evento.currentTarget.value);
            }}
          />
        </div>
      </div>
    </>
  );
}

interface NovoProps {
  readonly grandeza: Grandeza;
  /** Presente nas medidas: o tipo que já vem preenchido e as sugestões. */
  readonly tipo?: { readonly inicial: string; readonly sugestoes: readonly string[] };
  readonly aoRegistrar?: (tipo: string | null) => void;
}

/** Formulário de um registro novo (a data já vem com hoje). */
export function NovoRegistro({ grandeza, tipo, aoRegistrar }: NovoProps) {
  const idErro = useId();
  const { campos, mudar, falha, ocupado, salvar } = useFormulario(grandeza, {
    data: null,
    valor: '',
    tipo: tipo?.inicial ?? null,
  });
  const [status, setStatus] = useState('');

  async function aoEnviar(evento: SyntheticEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    setStatus('');
    const gravado = await salvar();
    if (gravado === null) return;
    mudar('valor', '');
    setStatus('Registro salvo.');
    aoRegistrar?.(gravado.tipo);
  }

  return (
    <Cartao>
      <form
        className="evo-form"
        noValidate
        aria-label="Novo registro"
        onSubmit={(evento) => {
          void aoEnviar(evento);
        }}
      >
        <CamposDoRegistro
          grandeza={grandeza}
          campos={campos}
          invalido={falha?.campo}
          idErro={idErro}
          mudar={(campo, valor) => {
            setStatus('');
            mudar(campo, valor);
          }}
          sugestoes={tipo?.sugestoes}
        />
        <div id={idErro}>
          <MensagemStatus mensagem={falha?.erro ?? status} erro={falha !== null} />
        </div>
        <Botao type="submit" variante="primario" bloco disabled={ocupado}>
          Registrar
        </Botao>
      </form>
    </Cartao>
  );
}

interface CorrigirProps {
  readonly grandeza: Grandeza;
  readonly registro: Registro;
  readonly onFechar: () => void;
  readonly onCorrigido: (tipo: string | null) => void;
}

function DialogoCorrigirRegistro({ grandeza, registro, onFechar, onCorrigido }: CorrigirProps) {
  const idErro = useId();
  const { campos, mudar, falha, ocupado, salvar } = useFormulario(
    grandeza,
    { data: registro.data, valor: paraTexto(registro.valor), tipo: registro.tipo },
    registro.id,
  );

  async function confirmar(): Promise<void> {
    const gravado = await salvar();
    if (gravado !== null) onCorrigido(gravado.tipo);
  }

  return (
    <DialogoConfirmacao
      titulo="Corrigir registro"
      rotuloConfirmar="Salvar correção"
      ocupado={ocupado}
      onConfirmar={() => {
        void confirmar();
      }}
      onCancelar={onFechar}
    >
      <div className="evo-form">
        <CamposDoRegistro grandeza={grandeza} campos={campos} invalido={falha?.campo} idErro={idErro} mudar={mudar} />
        <div id={idErro}>
          <MensagemStatus mensagem={falha?.erro ?? ''} erro />
        </div>
      </div>
    </DialogoConfirmacao>
  );
}

interface HistoricoProps {
  readonly grandeza: Grandeza;
  /** O que está sendo mostrado, ex.: "Peso corporal" ou "Cintura". */
  readonly titulo: string;
  /** Do mais antigo ao mais novo. */
  readonly registros: readonly Registro[];
  /** Depois de corrigir (o tipo pode ter mudado). */
  readonly aoCorrigir?: (tipo: string | null) => void;
  /** Excluiu o único registro (quem chama pode trocar o que está na tela). */
  readonly aoEsvaziar?: () => void;
}

/** Gráfico e tabela dos registros, com Corrigir e Excluir em cada linha. */
export function Historico({ grandeza, titulo, registros, aoCorrigir, aoEsvaziar }: HistoricoProps) {
  const agora = useAgora();
  const gravar = useGravar();
  const [todos, setTodos] = useState(false);
  const [corrigindo, setCorrigindo] = useState<Registro | null>(null);
  const [excluindo, setExcluindo] = useState<Registro | null>(null);
  // Objeto novo a cada ação: o efeito abaixo roda mesmo com o texto repetido.
  const [aviso, setAviso] = useState<{ readonly texto: string } | null>(null);
  const primeiraRevelada = useRef<HTMLTableCellElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const idTitulo = useId();

  const primeiro = registros[0];
  const ultimo = registros.at(-1);
  const recentes = [...registros].reverse();
  const visiveis = todos ? recentes : recentes.slice(0, REGISTROS_VISIVEIS);
  const texto = (valor: number): string => `${formatarNumero(valor)} ${grandeza.unidade}`;

  // Depois de corrigir ou excluir, a linha pode mudar de lugar ou sumir com o botão que
  // tinha o foco: ele vai para o título da lista (roda depois de o diálogo fechar).
  useEffect(() => {
    if (aviso !== null) tituloRef.current?.focus();
  }, [aviso]);

  // O botão "Mostrar todos" some ao ser usado: o foco vai para a primeira linha que apareceu.
  useEffect(() => {
    if (todos) primeiraRevelada.current?.focus();
  }, [todos]);

  async function confirmarExclusao(registro: Registro): Promise<void> {
    setOcupado(true);
    setErro('');
    try {
      await gravar((db) => excluir(db, registro.tipo === null ? 'peso_corporal' : 'medida', registro.id, agora()));
      // Sem registros, quem chama pode tirar a lista da tela: o aviso fica com ele.
      if (registros.length === 1 && aoEsvaziar !== undefined) aoEsvaziar();
      else setAviso({ texto: 'Registro excluído.' });
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'excluir o registro'));
    }
    setExcluindo(null);
    setOcupado(false);
  }

  function diferenca(de: number, para: number): string {
    const delta = Math.round((para - de) * 100) / 100;
    return `${delta > 0 ? '+' : ''}${texto(delta)}`;
  }

  return (
    <section aria-labelledby={idTitulo} className="secao">
      <h2 id={idTitulo} ref={tituloRef} tabIndex={-1} className="secao__titulo">
        {titulo}
      </h2>
      <MensagemStatus mensagem={erro === '' ? (aviso?.texto ?? '') : erro} erro={erro !== ''} />
      {primeiro === undefined || ultimo === undefined ? (
        <p className="texto-suave">Nenhum registro ainda.</p>
      ) : (
        <>
          <Cartao>
            <p className="evo-atual">
              <strong>{texto(ultimo.valor)}</strong> em {formatarData(ultimo.data)}
              {registros.length > 1 && ` · ${diferenca(primeiro.valor, ultimo.valor)} desde ${formatarData(primeiro.data)}`}
            </p>
            <Grafico
              titulo={titulo}
              unidade={grandeza.unidade}
              pontos={registros.map((r) => ({
                chave: r.id,
                data: r.data,
                instante: Date.parse(`${r.data}T12:00:00Z`),
                valor: r.valor,
              }))}
            />
          </Cartao>
          <Cartao>
            <table className="evo-tabela">
              <caption>Registros, do mais recente ao mais antigo</caption>
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">{grandeza.unidade === 'kg' ? 'Peso' : 'Valor'}</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((r, i) => (
                  <tr key={r.id}>
                    <th scope="row" {...(i === REGISTROS_VISIVEIS ? { ref: primeiraRevelada, tabIndex: -1 } : {})}>
                      {formatarData(r.data)}
                    </th>
                    <td>{texto(r.valor)}</td>
                    <td className="evo-tabela__acoes">
                      <Botao
                        variante="texto"
                        aria-label={`Corrigir registro de ${formatarData(r.data)}: ${texto(r.valor)}`}
                        onClick={() => {
                          setAviso(null);
                          setCorrigindo(r);
                        }}
                      >
                        Corrigir
                      </Botao>
                      <Botao
                        variante="texto-perigo"
                        aria-label={`Excluir registro de ${formatarData(r.data)}: ${texto(r.valor)}`}
                        onClick={() => {
                          setAviso(null);
                          setExcluindo(r);
                        }}
                      >
                        Excluir
                      </Botao>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visiveis.length < recentes.length && (
              <Botao
                variante="texto"
                bloco
                onClick={() => {
                  setTodos(true);
                }}
              >
                Mostrar todos os {recentes.length} registros
              </Botao>
            )}
          </Cartao>
        </>
      )}

      {corrigindo !== null && (
        <DialogoCorrigirRegistro
          grandeza={grandeza}
          registro={corrigindo}
          onFechar={() => {
            setCorrigindo(null);
          }}
          onCorrigido={(tipo) => {
            setCorrigindo(null);
            setAviso({ texto: 'Correção salva.' });
            aoCorrigir?.(tipo);
          }}
        />
      )}
      {excluindo !== null && (
        <DialogoConfirmacao
          titulo="Excluir este registro?"
          rotuloConfirmar="Excluir"
          perigo
          ocupado={ocupado}
          onConfirmar={() => {
            void confirmarExclusao(excluindo);
          }}
          onCancelar={() => {
            setExcluindo(null);
          }}
        >
          <p>
            {texto(excluindo.valor)} em {formatarData(excluindo.data)} sai do gráfico e da lista.
          </p>
        </DialogoConfirmacao>
      )}
    </section>
  );
}
