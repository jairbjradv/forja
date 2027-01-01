import { useId } from 'react';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  DIA_SEMANA_LONGO,
  Link,
  MensagemStatus,
  avisarMudanca,
  ROTULO_MUSCULO,
  iniciais,
  rotuloDias,
  segmento,
  useAgora,
  useLeitura,
} from '../../ui';
import { PainelPlano } from '../montar/PainelPlano';
import { BotaoComecar } from '../treino/BotaoComecar';
import { lerInicio, type DadosInicio, type ResumoTreino } from './dados';

const formatoDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

function primeiraMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

function textoExercicios(n: number): string {
  return n === 1 ? '1 exercício' : `${String(n)} exercícios`;
}

function textoMusculos(resumo: ResumoTreino): string {
  return resumo.musculos.length === 0
    ? 'Sem exercícios ainda'
    : resumo.musculos.map((m) => ROTULO_MUSCULO[m]).join(', ');
}

/** "feito", "em andamento" ou "hoje": sempre em texto, nunca só cor. */
function situacao(resumo: ResumoTreino, ehHoje: boolean): string | null {
  if (resumo.emAndamento) return 'em andamento';
  if (resumo.feitoNaSemana) return 'feito';
  return ehHoje ? 'hoje' : null;
}

function CartaoDeHoje({ dados }: { readonly dados: DadosInicio }) {
  const idTitulo = useId();
  const { hoje, proximo } = dados;

  if (hoje === undefined) {
    return (
      <Cartao como="section" aria-labelledby={idTitulo}>
        <h2 id={idTitulo} className="cartao__titulo">
          {proximo === undefined ? 'Nenhum treino cadastrado' : 'Hoje é descanso'}
        </h2>
        {proximo === undefined && (
          <>
            <p className="cartao__texto">Crie o seu primeiro treino: A, B, C, Upper, Lower, do seu jeito.</p>
            <Link para="/treino/novo" className="botao botao--secundario botao--bloco">
              Criar treino
            </Link>
          </>
        )}
        {proximo !== undefined && (
          <>
            <p className="cartao__texto">
              Próximo treino: {proximo.resumo.treino.nome} ·{' '}
              {proximo.emDias === 1 ? 'amanhã' : (DIA_SEMANA_LONGO[proximo.diaSemana] ?? '')}
            </p>
            <Link para={`/treino/${segmento(proximo.resumo.treino.id)}`} className="botao botao--secundario botao--bloco">
              Ver {proximo.resumo.treino.nome}
            </Link>
          </>
        )}
      </Cartao>
    );
  }

  const id = segmento(hoje.treino.id);
  const vazio = hoje.exercicios === 0;
  const concluido = hoje.concluidoHoje && !hoje.emAndamento && !vazio;

  if (concluido) {
    // Treino do dia já feito: estado concluído, e refazer é uma ação secundária.
    return (
      <Cartao como="section" aria-labelledby={idTitulo}>
        <p className="cartao__etiqueta">{hoje.treino.nome}</p>
        <h2 id={idTitulo} className="cartao__titulo">
          Treino concluído hoje
        </h2>
        <p className="cartao__texto">Bom trabalho. Se quiser treinar de novo, é só começar outra sessão.</p>
        <BotaoComecar treinoId={hoje.treino.id} rotulo="Começar de novo" variante="secundario" destino={`/treino/${id}`} />
      </Cartao>
    );
  }

  const rotuloDoLink = hoje.emAndamento ? 'Continuar treino' : vazio ? 'Montar treino' : null;

  return (
    <Cartao variante="destaque" como="section" aria-labelledby={idTitulo}>
      <p className="cartao__etiqueta">Treino de hoje</p>
      <h2 id={idTitulo} className="cartao__titulo">
        {hoje.treino.nome}
      </h2>
      <p className="cartao__texto">
        {hoje.emAndamento
          ? 'Treino em andamento'
          : vazio
            ? 'Este treino ainda não tem exercícios.'
            : `${textoExercicios(hoje.exercicios)} · você escolhe a ordem`}
      </p>
      {rotuloDoLink === null ? (
        <BotaoComecar treinoId={hoje.treino.id} variante="claro" destino={`/treino/${id}`} />
      ) : (
        <Link para={`/treino/${id}`} className="botao botao--claro botao--bloco">
          {rotuloDoLink}
        </Link>
      )}
    </Cartao>
  );
}

function ListaDeTreinos({ dados }: { readonly dados: DadosInicio }) {
  const idTitulo = useId();
  return (
    <section aria-labelledby={idTitulo} className="secao">
      <h2 id={idTitulo} className="secao__titulo">
        Meus treinos
      </h2>
      <ul className="lista-cartoes">
        {dados.resumos.map((resumo) => {
          const ehHoje = dados.hoje?.treino.id === resumo.treino.id;
          const estado = situacao(resumo, ehHoje);
          return (
            <li key={resumo.treino.id}>
              <Link
                para={`/treino/${segmento(resumo.treino.id)}`}
                className={`item-treino${ehHoje ? ' item-treino--hoje' : ''}`}
              >
                <span className="item-treino__selo" aria-hidden="true">
                  {iniciais(resumo.treino.nome)}
                </span>
                <span className="item-treino__texto">
                  <span className="item-treino__nome">{resumo.treino.nome}</span>
                  <span className="item-treino__detalhe">
                    {[rotuloDias(resumo.treino.dias_semana), textoMusculos(resumo)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {estado !== null && <span className="item-treino__estado">{estado}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link para="/treino/novo" className="adicionar">
        + Novo treino
      </Link>
    </section>
  );
}

/** Início: treino de hoje e a lista Meus treinos (o aviso de backup fica nos Ajustes). */
export function TelaInicio() {
  const agora = useAgora();
  const leitura = useLeitura('inicio', (db) => lerInicio(db, agora()));
  const dia = primeiraMaiuscula(formatoDia.format(agora()));

  return (
    <>
      <CabecalhoTela sobretitulo={dia} titulo="Bora treinar" />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && (
        <div className="pilha">
          <MensagemStatus erro mensagem={leitura.mensagem} />
          <Botao variante="primario" onClick={avisarMudanca}>
            Tentar de novo
          </Botao>
        </div>
      )}
      {leitura.estado === 'pronto' && (
        <div className="pilha">
          <PainelPlano />
          <CartaoDeHoje dados={leitura.dados} />
          <ListaDeTreinos dados={leitura.dados} />
          <Link para="/montar" className="botao botao--texto">
            Montar meu treino
          </Link>
          <Link para="/volume" className="botao botao--texto">
            Volume semanal
          </Link>
          <Link para="/evolucao" className="botao botao--texto">
            Evolução
          </Link>
        </div>
      )}
    </>
  );
}
