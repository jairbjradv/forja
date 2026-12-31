import { useId, useRef, useState } from 'react';
import {
  Botao,
  Cartao,
  Link,
  MensagemStatus,
  ROTULO_MUSCULO,
  mensagemDoErro,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { Alertas } from './Alertas';
import { lerConselhos, responderDeload, responderVolume, type SugestaoDeVolume } from './dados';
import { TEXTO_MOTIVO, TEXTO_SEMANA_LEVE, seriesUteis } from './textos';
import './recuperacao.css';

function textoDaSugestao({ prioridade, avaliacao }: SugestaoDeVolume): string {
  const { motivo, series_semana, volume_sugerido, meta_semanal } = avaliacao;
  const meta =
    meta_semanal === prioridade.meta_semanal
      ? `A meta continua ${String(meta_semanal)}.`
      : `A meta passa de ${String(prioridade.meta_semanal)} para ${String(meta_semanal)}.`;
  return `${TEXTO_MOTIVO[motivo]} Semana passada: ${seriesUteis(series_semana)}. Nesta semana: ${String(volume_sugerido)}. ${meta}`;
}

/** Sugestões opcionais do treino em andamento: aceitar ou recusar. */
export function Sugestoes({ sessaoId }: { readonly sessaoId: string }) {
  const agora = useAgora();
  const gravar = useGravar();
  const idTitulo = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });
  const leitura = useLeitura(`sugestoes:${sessaoId}`, (db) => lerConselhos(db, sessaoId, agora()));

  if (leitura.estado === 'carregando') return null;
  if (leitura.estado === 'erro') return <p className="texto-aviso">{leitura.mensagem}</p>;
  if (leitura.dados === null) {
    return <p className="texto-suave">Há uma data inválida no histórico: sem sugestões por enquanto.</p>;
  }
  const { alertas, pendentes, mantidos } = leitura.dados;
  const temSinal =
    alertas.sem_progresso.length > 0 || alertas.so_cansaco || alertas.recuperacao || alertas.deload_em_andamento;
  const vazio = !temSinal && !alertas.sugerir_deload && pendentes.length === 0 && mantidos.length === 0;
  if (vazio && mensagem.texto === '') return null;

  async function responder(acao: (db: IDBDatabase) => Promise<void>, feito: string): Promise<void> {
    setOcupado(true);
    try {
      await gravar(acao);
      setMensagem({ texto: feito, erro: false });
      titulo.current?.focus();
    } catch (falha) {
      setMensagem({ texto: mensagemDoErro(falha, 'guardar a resposta'), erro: true });
    }
    setOcupado(false);
  }

  return (
    <section aria-labelledby={idTitulo} className="pilha">
      <h2 id={idTitulo} ref={titulo} tabIndex={-1} className="secao__titulo">
        Sugestões
      </h2>
      <Alertas alertas={alertas} />

      {alertas.sugerir_deload && (
        <Cartao variante="aviso">
          <h3 className="recuperacao__subtitulo">Fazer uma semana leve?</h3>
          <p className="recuperacao__texto">
            Por 7 dias: {TEXTO_SEMANA_LEVE}. Você decide.
          </p>
          <div className="recuperacao__acoes">
            <Botao
              variante="primario"
              disabled={ocupado}
              onClick={() => {
                void responder((db) => responderDeload(db, sessaoId, true, agora()), 'Semana leve começou hoje.');
              }}
            >
              Aceitar semana leve
            </Botao>
            <Botao
              disabled={ocupado}
              onClick={() => {
                void responder((db) => responderDeload(db, sessaoId, false, agora()), 'Tudo certo, sem semana leve.');
              }}
            >
              Recusar semana leve
            </Botao>
          </div>
        </Cartao>
      )}

      {pendentes.map((sugestao) => {
        const nome = ROTULO_MUSCULO[sugestao.musculo];
        const acao = sugestao.avaliacao.acao === 'aumentar' ? 'aumentar' : 'reduzir';
        return (
          <Cartao key={sugestao.musculo}>
            <h3 className="recuperacao__subtitulo">
              {nome}: {acao} séries
            </h3>
            <p className="recuperacao__texto">{textoDaSugestao(sugestao)}</p>
            <div className="recuperacao__acoes">
              <Botao
                variante="primario"
                disabled={ocupado}
                aria-label={`Aceitar sugestão de ${nome}`}
                onClick={() => {
                  void responder(
                    (db) => responderVolume(db, sessaoId, sugestao, true, agora()),
                    `${nome}: sugestão aceita.`,
                  );
                }}
              >
                Aceitar
              </Botao>
              <Botao
                disabled={ocupado}
                aria-label={`Recusar sugestão de ${nome}`}
                onClick={() => {
                  void responder(
                    (db) => responderVolume(db, sessaoId, sugestao, false, agora()),
                    `${nome}: sugestão recusada.`,
                  );
                }}
              >
                Recusar
              </Botao>
            </div>
          </Cartao>
        );
      })}

      {mantidos.length > 0 && (
        <details className="recuperacao__detalhes">
          <summary>Músculos que ficam como estão</summary>
          <ul className="recuperacao__sinais">
            {mantidos.map(({ musculo, avaliacao }) => (
              <li key={musculo}>
                {ROTULO_MUSCULO[musculo]}: {TEXTO_MOTIVO[avaliacao.motivo]}
              </li>
            ))}
          </ul>
          <Link para="/prioridade" className="botao botao--texto">
            Mudar prioridade
          </Link>
        </details>
      )}

      <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />
    </section>
  );
}
