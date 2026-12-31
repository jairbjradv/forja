import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { lerDescansoS } from '../../dados/estadoLocal';
import { ErroValidacao, MAX_OBSERVACAO, MAX_REPS_PLANO } from '../../dados/esquema';
import { listarAtivos, obter } from '../../dados/repositorio';
import type { Exercicio, Treino, TreinoExercicio } from '../../dados/tipos';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  Link,
  MensagemStatus,
  Stepper,
  mensagemDoErro,
  navegar,
  segmento,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { exerciciosDoTreino } from '../catalogo/dados';
import { AlternativaEmUso, normalizarObservacao, salvarPlano } from './gerenciar';
import { textoDescanso } from './plano';
import './treino-form.css';

const DESCANSOS_S: readonly number[] = [60, 90, 120, 150, 180, 240, 300];

interface Dados {
  readonly treino: Treino;
  readonly exercicio: Exercicio;
  readonly ligacao: TreinoExercicio;
  /** Exercícios que podem ser a alternativa: os que o treino ainda não usa, mais a atual. */
  readonly opcoes: readonly Exercicio[];
  readonly descansoPadraoS: number;
}

async function lerPlano(db: IDBDatabase, treinoId: string, exercicioId: string): Promise<Dados | null> {
  const [treino, exercicios, ligacoes, descansoPadraoS] = await Promise.all([
    obter(db, 'treino', treinoId),
    listarAtivos(db, 'exercicio'),
    listarAtivos(db, 'treino_exercicio'),
    lerDescansoS(db),
  ]);
  const ligacao = ligacoes.find((l) => l.treino_id === treinoId && l.exercicio_id === exercicioId);
  const exercicio = exercicios.find((e) => e.id === exercicioId);
  if (treino === undefined || treino.excluido || ligacao === undefined || exercicio === undefined) return null;
  const usados = exerciciosDoTreino(ligacoes, treinoId);
  const opcoes = exercicios
    .filter((e) => e.id === ligacao.alternativa_id || !usados.has(e.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { treino, exercicio, ligacao, opcoes, descansoPadraoS };
}

/** Campo de repetições: vazio ou inteiro de 1 a MAX_REPS_PLANO (undefined = inválido). */
function lerReps(texto: string): number | null | undefined {
  const limpo = texto.trim();
  if (limpo === '') return null;
  const n = Number(limpo);
  return /^\d+$/.test(limpo) && n >= 1 && n <= MAX_REPS_PLANO ? n : undefined;
}

function conferirFaixa(
  textoMin: string,
  textoMax: string,
): { readonly min: number | null; readonly max: number | null } | { readonly erro: string } {
  const min = lerReps(textoMin);
  const max = lerReps(textoMax);
  if (min === undefined || max === undefined) return { erro: `As repetições vão de 1 a ${String(MAX_REPS_PLANO)}.` };
  if ((min === null) !== (max === null)) return { erro: 'Preencha o mínimo e o máximo, ou deixe os dois vazios.' };
  if (min !== null && max !== null && min > max) return { erro: 'O máximo não pode ser menor que o mínimo.' };
  return { min, max };
}

function Formulario({ dados }: { readonly dados: Dados }) {
  const agora = useAgora();
  const gravar = useGravar();
  const id = useId();
  const { ligacao, treino, exercicio } = dados;
  const [series, setSeries] = useState(ligacao.series_planejadas);
  const [repsMin, setRepsMin] = useState(ligacao.reps_min === null ? '' : String(ligacao.reps_min));
  const [repsMax, setRepsMax] = useState(ligacao.reps_max === null ? '' : String(ligacao.reps_max));
  const [descanso, setDescanso] = useState(ligacao.descanso_s);
  const [alternativa, setAlternativa] = useState(ligacao.alternativa_id ?? '');
  const [observacao, setObservacao] = useState(ligacao.observacao ?? '');
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });
  const [ocupado, setOcupado] = useState(false);
  const minRef = useRef<HTMLInputElement>(null);

  const caminhoTreino = `/treino/${segmento(treino.id)}`;
  // Um descanso fora da lista (vindo de backup) continua selecionável.
  const descansos = descanso === null || DESCANSOS_S.includes(descanso) ? DESCANSOS_S : [...DESCANSOS_S, descanso].sort((a, b) => a - b);

  async function salvar(destino: string): Promise<void> {
    const faixa = conferirFaixa(repsMin, repsMax);
    if ('erro' in faixa) {
      setMensagem({ texto: faixa.erro, erro: true });
      minRef.current?.focus();
      return;
    }
    setOcupado(true);
    setMensagem({ texto: '', erro: false });
    try {
      await gravar((db) =>
        salvarPlano(
          db,
          ligacao.id,
          {
            series_planejadas: series,
            reps_min: faixa.min,
            reps_max: faixa.max,
            descanso_s: descanso,
            alternativa_id: alternativa === '' ? null : alternativa,
            observacao: normalizarObservacao(observacao),
          },
          agora(),
        ),
      );
      navegar(destino, { substituir: true });
    } catch (erro) {
      setOcupado(false);
      const texto =
        erro instanceof AlternativaEmUso
          ? 'Este exercício já está no treino. Escolha outra alternativa.'
          : erro instanceof ErroValidacao
            ? 'A observação tem caracteres que não podem ser usados.'
            : mensagemDoErro(erro, 'salvar o plano');
      setMensagem({ texto, erro: true });
    }
  }

  return (
    <form
      className="treino-form"
      noValidate
      onSubmit={(evento: SyntheticEvent<HTMLFormElement>) => {
        evento.preventDefault();
        void salvar(caminhoTreino);
      }}
    >
      <Cartao>
        <Stepper rotulo="Séries válidas" valor={series} passo={1} minimo={0} maximo={20} onChange={setSeries} />
        <div className="treino-form__lado-a-lado">
          <div className="treino-form__campo">
            <label htmlFor={`${id}-min`} className="treino-form__rotulo">
              Reps: mínimo
            </label>
            <input
              ref={minRef}
              id={`${id}-min`}
              className="treino-form__entrada"
              inputMode="numeric"
              autoComplete="off"
              value={repsMin}
              onChange={(evento) => {
                setRepsMin(evento.currentTarget.value);
              }}
            />
          </div>
          <div className="treino-form__campo">
            <label htmlFor={`${id}-max`} className="treino-form__rotulo">
              Reps: máximo
            </label>
            <input
              id={`${id}-max`}
              className="treino-form__entrada"
              inputMode="numeric"
              autoComplete="off"
              value={repsMax}
              onChange={(evento) => {
                setRepsMax(evento.currentTarget.value);
              }}
            />
          </div>
        </div>
        <div className="treino-form__campo">
          <label htmlFor={`${id}-descanso`} className="treino-form__rotulo">
            Descanso
          </label>
          <select
            id={`${id}-descanso`}
            className="treino-form__entrada"
            value={descanso === null ? '' : String(descanso)}
            onChange={(evento) => {
              const valor = evento.currentTarget.value;
              setDescanso(valor === '' ? null : Number(valor));
            }}
          >
            <option value="">Padrão dos Ajustes ({textoDescanso(dados.descansoPadraoS)})</option>
            {descansos.map((s) => (
              <option key={s} value={String(s)}>
                {textoDescanso(s)}
              </option>
            ))}
          </select>
        </div>
      </Cartao>

      <Cartao>
        <div className="treino-form__campo">
          <label htmlFor={`${id}-alt`} className="treino-form__rotulo">
            Alternativa (ou)
          </label>
          <select
            id={`${id}-alt`}
            className="treino-form__entrada"
            value={alternativa}
            onChange={(evento) => {
              setAlternativa(evento.currentTarget.value);
            }}
          >
            <option value="">Nenhuma</option>
            {dados.opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
          <p className="treino-form__ajuda">O que você pode fazer no lugar, se o aparelho estiver ocupado.</p>
        </div>
        <Botao
          bloco
          disabled={ocupado}
          onClick={() => {
            void salvar(`${caminhoTreino}/exercicio/${segmento(exercicio.id)}/alternativa`);
          }}
        >
          Salvar e buscar alternativa no catálogo
        </Botao>
      </Cartao>

      <Cartao>
        <div className="treino-form__campo">
          <label htmlFor={`${id}-obs`} className="treino-form__rotulo">
            Observação (opcional)
          </label>
          <textarea
            id={`${id}-obs`}
            className="treino-form__entrada treino-form__texto-longo"
            rows={3}
            maxLength={MAX_OBSERVACAO}
            value={observacao}
            placeholder="Ex.: cada perna; última série com rest-pause."
            onChange={(evento) => {
              setObservacao(evento.currentTarget.value);
            }}
          />
        </div>
      </Cartao>

      <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />

      <div className="treino-form__acoes">
        <Botao type="submit" variante="primario" bloco disabled={ocupado}>
          Salvar
        </Botao>
      </div>
    </form>
  );
}

/** Plano de um exercício no treino: séries, faixa, descanso, alternativa e observação. */
export function TelaPlano({ treinoId, exercicioId }: { readonly treinoId: string; readonly exercicioId: string }) {
  const leitura = useLeitura(`plano:${treinoId}:${exercicioId}`, (db) => lerPlano(db, treinoId, exercicioId));
  // Guarda a primeira leitura: depois de salvar o formulário não pisca.
  const [dados, setDados] = useState<Dados | null | undefined>(undefined);
  if (dados === undefined && leitura.estado === 'pronto') setDados(leitura.dados);
  const caminhoTreino = `/treino/${segmento(treinoId)}`;

  return (
    <>
      <CabecalhoTela
        titulo={dados?.exercicio.nome ?? 'Ajustar no treino'}
        voltarPara={caminhoTreino}
        voltarRotulo={dados?.treino.nome ?? 'Treino'}
        {...(dados === null || dados === undefined ? {} : { subtitulo: `Plano em ${dados.treino.nome}` })}
      />
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {dados === undefined && leitura.estado === 'carregando' && <Carregando />}
      {dados === null && (
        <>
          <p className="texto-suave">Este exercício não está mais neste treino.</p>
          <Link para={caminhoTreino} className="botao botao--primario">
            Voltar ao treino
          </Link>
        </>
      )}
      {dados !== null && dados !== undefined && <Formulario dados={dados} />}
    </>
  );
}
