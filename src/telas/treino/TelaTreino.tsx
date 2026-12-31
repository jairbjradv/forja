import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { limparTimer } from "../../dados/estadoLocal";
import { excluir } from "../../dados/repositorio";
import { descartarSessao } from "../../sessao/sessao";
import {
  BarraProgresso,
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  DialogoConfirmacao,
  Link,
  dataCurta,
  MensagemStatus,
  ROTULO_EQUIPAMENTO,
  mensagemDoErro,
  navegar,
  segmento,
  useAgora,
  useGravar,
  useLeitura,
} from "../../ui";
import { Sugestoes } from "../recuperacao/Sugestoes";
import { BotaoComecar } from "./BotaoComecar";
import {
  concluido,
  lerTreino,
  type DadosTreino,
  type ItemTreino,
} from "./dados";
import { moverExercicio } from "./gerenciar";
import { textoDescanso, textoPlano } from "./plano";
import "./treino-form.css";

/** Começar e finalizar ficam no mesmo lugar: um segundo toque sem querer é ignorado. */
const ESPERA_APOS_COMECAR_MS = 1000;

function textoSeries(item: ItemTreino): string {
  const equipamento = ROTULO_EQUIPAMENTO[item.exercicio.equipamento];
  return item.planejadas > 0
    ? `${equipamento} · ${String(item.feitas)} de ${String(item.planejadas)} séries válidas`
    : `${equipamento} · ${String(item.feitas)} ${item.feitas === 1 ? "série válida" : "séries válidas"}`;
}

function estadoDoItem(item: ItemTreino): { classe: string; rotulo: string } {
  if (concluido(item)) return { classe: "concluido", rotulo: "Concluído" };
  if (item.feitas > 0) return { classe: "andamento", rotulo: "Em andamento" };
  return { classe: "pendente", rotulo: "" };
}

interface LinhaProps {
  readonly item: ItemTreino;
  readonly treinoId: string;
  readonly primeiro: boolean;
  readonly ultimo: boolean;
  readonly onMover: (item: ItemTreino, passo: -1 | 1) => void;
  readonly onRemover: (item: ItemTreino) => void;
}

function LinhaExercicio({ item, treinoId, primeiro, ultimo, onMover, onRemover }: LinhaProps) {
  const estado = estadoDoItem(item);
  const base = `/treino/${segmento(treinoId)}/exercicio`;
  const plano = [
    textoPlano(item.planejadas, item.repsMin, item.repsMax),
    item.descansoS === null ? "" : `descanso ${textoDescanso(item.descansoS)}`,
  ]
    .filter((parte) => parte !== "")
    .join(" · ");
  const nome = item.exercicio.nome;
  return (
    <li className="item-exercicio item-exercicio--plano">
      {/* Sempre abre o exercício; sem sessão, a própria tela do exercício oferece começar. */}
      <Link para={`${base}/${segmento(item.exercicio.id)}`} className="item-exercicio__principal">
        <span className={`marca marca--${estado.classe}`} aria-hidden="true">
          {estado.classe === "concluido" ? "✓" : ""}
        </span>
        <span className="item-exercicio__texto">
          <span className="item-exercicio__nome">{nome}</span>
          <span className="item-exercicio__detalhe">
            {textoSeries(item)}
            {estado.rotulo !== "" && ` · ${estado.rotulo}`}
          </span>
          {plano !== "" && <span className="item-exercicio__detalhe">{plano}</span>}
        </span>
      </Link>
      {item.alternativa !== null && (
        <Link para={`${base}/${segmento(item.alternativa.id)}`} className="item-exercicio__alternativa">
          ou {item.alternativa.nome}
        </Link>
      )}
      {item.observacao !== null && <p className="observacao item-exercicio__observacao">{item.observacao}</p>}
      <div className="item-exercicio__acoes">
        {/* aria-disabled: nas pontas o botão continua focável (o foco não se perde ao mover). */}
        <Botao
          variante="texto"
          aria-label={`Subir ${nome}`}
          aria-disabled={primeiro}
          onClick={() => {
            if (!primeiro) onMover(item, -1);
          }}
        >
          ↑
        </Botao>
        <Botao
          variante="texto"
          aria-label={`Descer ${nome}`}
          aria-disabled={ultimo}
          onClick={() => {
            if (!ultimo) onMover(item, 1);
          }}
        >
          ↓
        </Botao>
        <Botao
          variante="texto"
          aria-label={`Ajustar ${nome} no treino`}
          onClick={() => {
            navegar(`${base}/${segmento(item.exercicio.id)}/plano`);
          }}
        >
          Ajustar
        </Botao>
        <Botao
          variante="texto-perigo"
          aria-label={`Remover ${nome} do treino`}
          onClick={() => {
            onRemover(item);
          }}
        >
          Remover
        </Botao>
      </div>
    </li>
  );
}

function ConteudoTreino({
  dados,
  treinoId,
}: {
  readonly dados: DadosTreino;
  readonly treinoId: string;
}) {
  const agora = useAgora();
  const gravar = useGravar();
  const idLista = useId();
  const tituloLista = useRef<HTMLHeadingElement>(null);
  const [removendo, setRemovendo] = useState<ItemTreino | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState({ texto: "", erro: false });

  const { itens, sessao, pendente, seriesNaSessao } = dados;
  const planejadas = itens.reduce((soma, i) => soma + i.planejadas, 0);
  const feitas = itens.reduce((soma, i) => soma + i.feitas, 0);
  const concluidos = itens.filter(concluido).length;
  const id = segmento(treinoId);

  async function confirmarRemocao(item: ItemTreino): Promise<void> {
    setOcupado(true);
    try {
      await gravar((db) => excluir(db, "treino_exercicio", item.id, agora()));
      // Fecha o diálogo já aqui (ele devolve o foco ao botão antigo) e só depois move o foco.
      flushSync(() => {
        setRemovendo(null);
      });
      setMensagem({
        texto: `${item.exercicio.nome} saiu do treino.`,
        erro: false,
      });
      tituloLista.current?.focus();
    } catch (erro) {
      setRemovendo(null);
      setMensagem({
        texto: mensagemDoErro(erro, "remover o exercício"),
        erro: true,
      });
    } finally {
      setOcupado(false);
    }
  }

  function acabouDeComecar(): boolean {
    if (sessao === null) return false;
    const decorrido = agora().getTime() - Date.parse(sessao.inicio);
    return decorrido >= 0 && decorrido < ESPERA_APOS_COMECAR_MS;
  }

  async function descartar(sessaoId: string): Promise<void> {
    if (acabouDeComecar()) return;
    setOcupado(true);
    try {
      await gravar(async (db) => {
        await descartarSessao(db, sessaoId, agora());
        // Um descanso que sobrou não atrapalha: falhar aqui não desfaz o descarte.
        await limparTimer(db).catch(() => undefined);
      });
      setMensagem({ texto: "Treino descartado.", erro: false });
    } catch (erro) {
      setMensagem({ texto: mensagemDoErro(erro, "descartar o treino"), erro: true });
    }
    setOcupado(false);
  }

  async function mover(item: ItemTreino, passo: -1 | 1): Promise<void> {
    try {
      await gravar((db) => moverExercicio(db, treinoId, item.id, passo, agora()));
      const posicao = itens.findIndex((i) => i.id === item.id) + passo + 1;
      setMensagem({
        texto: `${item.exercicio.nome} agora é o ${String(posicao)}º de ${String(itens.length)}.`,
        erro: false,
      });
    } catch (erro) {
      setMensagem({ texto: mensagemDoErro(erro, "mudar a ordem"), erro: true });
    }
  }

  return (
    <>
      {itens.length > 0 && (
        <Cartao como="section" aria-labelledby={`${idLista}-progresso`}>
          <h2 id={`${idLista}-progresso`} className="visualmente-oculto">
            Progresso do treino
          </h2>
          <div className="progresso-resumo">
            <span>
              {concluidos} de {itens.length}{" "}
              {itens.length === 1
                ? "exercício concluído"
                : "exercícios concluídos"}
            </span>
            <span>
              {planejadas > 0
                ? `${String(feitas)} de ${String(planejadas)} séries válidas`
                : `${String(feitas)} séries válidas`}
            </span>
          </div>
          <BarraProgresso
            valor={feitas}
            maximo={planejadas}
            rotulo="Séries válidas feitas"
          />
        </Cartao>
      )}

      {pendente !== null && (
        <Cartao variante="aviso">
          <p>O treino de {dataCurta(pendente.inicio)} ficou sem finalizar.</p>
          <Link para={`/treino/${id}/finalizar`} className="botao botao--bloco">
            Finalizar o treino de {dataCurta(pendente.inicio)}
          </Link>
        </Cartao>
      )}

      {sessao !== null && <Sugestoes sessaoId={sessao.id} />}

      <section aria-labelledby={idLista}>
        <h2
          id={idLista}
          ref={tituloLista}
          tabIndex={-1}
          className="secao__titulo"
        >
          Exercícios
        </h2>
        {itens.length === 0 ? (
          <p className="texto-suave">
            Este treino ainda não tem exercícios. Adicione o primeiro abaixo.
          </p>
        ) : (
          <ul className="lista-cartoes">
            {itens.map((item, posicao) => (
              <LinhaExercicio
                key={item.id}
                item={item}
                treinoId={treinoId}
                primeiro={posicao === 0}
                ultimo={posicao === itens.length - 1}
                onMover={(movido, passo) => {
                  void mover(movido, passo);
                }}
                onRemover={setRemovendo}
              />
            ))}
          </ul>
        )}
        <Link para={`/treino/${id}/adicionar`} className="adicionar">
          + Adicionar exercício
        </Link>
      </section>

      <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />

      <div className="acao-fixa">
        {sessao !== null ? (
          <>
            <Link
              para={`/treino/${id}/finalizar`}
              className="botao botao--escuro botao--bloco"
              onClick={(evento) => {
                if (acabouDeComecar()) evento.preventDefault();
              }}
            >
              Finalizar treino
            </Link>
            {seriesNaSessao === 0 && (
              <Botao
                variante="texto-perigo"
                bloco
                disabled={ocupado}
                onClick={() => {
                  void descartar(sessao.id);
                }}
              >
                Descartar treino
              </Botao>
            )}
          </>
        ) : itens.length > 0 ? (
          <BotaoComecar treinoId={treinoId} />
        ) : null}
      </div>

      {removendo !== null && (
        <DialogoConfirmacao
          titulo="Remover do treino?"
          rotuloConfirmar="Remover"
          perigo
          ocupado={ocupado}
          onConfirmar={() => {
            void confirmarRemocao(removendo);
          }}
          onCancelar={() => {
            setRemovendo(null);
          }}
        >
          <p>
            {removendo.exercicio.nome} sai deste treino. As séries já
            registradas continuam guardadas no histórico.
          </p>
        </DialogoConfirmacao>
      )}

    </>
  );
}

/** Treino do dia: exercícios em ordem livre, progresso, adicionar, remover e finalizar. */
export function TelaTreino({ treinoId }: { readonly treinoId: string }) {
  const agora = useAgora();
  const leitura = useLeitura(`treino:${treinoId}`, (db) =>
    lerTreino(db, treinoId, agora()),
  );
  const dados = leitura.estado === "pronto" ? leitura.dados : null;
  const treino = dados?.treino ?? null;

  const subtitulo =
    dados === null || treino === null
      ? undefined
      : dados.itens.length === 0
        ? "Adicione exercícios para começar."
        : dados.sessao !== null
          ? "Escolha por onde começar. A ordem é livre."
          : "Toque em Começar treino para registrar as séries.";

  return (
    <>
      <CabecalhoTela
        voltarPara="/"
        titulo={
          dados !== null && treino === null
            ? "Treino não encontrado"
            : (treino?.nome ?? "Treino")
        }
        {...(treino === null
          ? {}
          : {
              sobretitulo: dados?.ehHoje === true ? "Treino de hoje" : "Treino",
            })}
        {...(subtitulo === undefined ? {} : { subtitulo })}
      />
      {leitura.estado === "carregando" && <Carregando />}
      {leitura.estado === "erro" && (
        <MensagemStatus erro mensagem={leitura.mensagem} />
      )}
      {dados !== null && treino === null && (
        <p className="texto-suave">
          Este treino não existe mais. Volte ao início e escolha outro.
        </p>
      )}
      {dados !== null && treino !== null && (
        <>
          {treino.observacao !== null && (
            <Cartao>
              <p className="observacao">{treino.observacao}</p>
            </Cartao>
          )}
          <ConteudoTreino dados={dados} treinoId={treinoId} />
          <Link para={`/treino/${segmento(treinoId)}/editar`} className="botao botao--texto">
            Editar nome, dias e observações
          </Link>
        </>
      )}
    </>
  );
}
