import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { gravarTimer, lerTimer, limparTimer } from '../../dados/estadoLocal';
import { adicionarTempo, restanteMs, restanteSegundos, type TimerDescanso } from '../../regras';
import { Botao, Cartao, MensagemStatus, mensagemDoErro, useAgora, useGravar, useLeitura } from '../../ui';
import { formatarTempo } from './dados';

function chaveDoTimer(timer: TimerDescanso): string {
  return `${String(timer.iniciado_em_ms)}:${String(timer.duracao_ms)}`;
}

/**
 * Mantém a tela repintando enquanto o descanso corre, SEM contar ticks: o valor
 * mostrado vem sempre do relógio (`restanteMs(timer, agora)` no render). O
 * `setInterval` só pede um novo desenho. Também relê o relógio quando a aba volta
 * (`visibilitychange`) ou a página é restaurada (`pageshow`), e para o intervalo
 * quando a aba fica oculta ou o descanso termina.
 */
function useRepintarDescanso(
  timer: TimerDescanso | null,
  agora: () => Date,
  aoTerminar: (chave: string) => void,
): void {
  const [, repintar] = useReducer((n: number) => n + 1, 0);
  const avisar = useRef(aoTerminar);
  useEffect(() => {
    avisar.current = aoTerminar;
  });
  const iniciado = timer?.iniciado_em_ms;
  const duracao = timer?.duracao_ms;

  useEffect(() => {
    if (iniciado === undefined || duracao === undefined) return undefined;
    const atual: TimerDescanso = { iniciado_em_ms: iniciado, duracao_ms: duracao };
    const chave = chaveDoTimer(atual);
    // Só anuncia o fim de um descanso que esta tela viu correndo (não de um que já
    // tinha acabado quando o app foi aberto).
    let visto = restanteMs(atual, agora().getTime()) > 0;
    let intervalo: number | undefined;

    const parar = (): void => {
      if (intervalo !== undefined) window.clearInterval(intervalo);
      intervalo = undefined;
    };
    /** Relê o relógio e repinta. Devolve se o descanso ainda corre. */
    const verificar = (): boolean => {
      repintar();
      if (restanteMs(atual, agora().getTime()) > 0) {
        visto = true;
        return true;
      }
      parar();
      if (visto) avisar.current(chave);
      visto = false;
      return false;
    };
    const iniciar = (): void => {
      if (intervalo === undefined && document.visibilityState === 'visible') {
        intervalo = window.setInterval(verificar, 1000);
      }
    };
    const aoVoltar = (): void => {
      if (document.visibilityState === 'visible') {
        if (verificar()) iniciar();
      } else {
        parar();
      }
    };

    if (visto) iniciar();
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('pageshow', aoVoltar);
    return () => {
      parar();
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('pageshow', aoVoltar);
    };
  }, [iniciado, duracao, agora]);
}

/**
 * Cartão do descanso entre séries. O timer é um só para o app todo (fica no
 * IndexedDB): reabrir o app ou outra tela de exercício retoma de onde está.
 */
export function Descanso() {
  const agora = useAgora();
  const gravar = useGravar();
  const idTitulo = useId();
  const leitura = useLeitura('timer-descanso', (db) => lerTimer(db, agora().getTime()));
  const timer = leitura.estado === 'pronto' ? leitura.dados : null;
  const [terminado, setTerminado] = useState('');
  const [erro, setErro] = useState('');
  useRepintarDescanso(timer, agora, setTerminado);

  const agoraMs = agora().getTime();
  const chave = timer === null ? '' : chaveDoTimer(timer);
  const restante = timer === null ? 0 : restanteSegundos(timer, agoraMs);
  const fimAnunciado = timer !== null && terminado === chave;
  const mostrar = timer !== null && (restante > 0 || fimAnunciado);

  async function acrescentar(atual: TimerDescanso): Promise<void> {
    setErro('');
    try {
      await gravar((db) => gravarTimer(db, adicionarTempo(atual, agora().getTime())));
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'somar 30 segundos'));
    }
  }

  async function pular(): Promise<void> {
    setErro('');
    try {
      await gravar((db) => limparTimer(db));
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'pular o descanso'));
    }
  }

  return (
    <Cartao como="section" aria-labelledby={idTitulo} className="descanso">
      <div className="descanso__linha">
        <div>
          <h2 id={idTitulo} className="descanso__rotulo">
            Descanso
          </h2>
          {mostrar ? (
            <p className="descanso__tempo">{formatarTempo(restante)}</p>
          ) : (
            <p className="texto-suave">Começa quando você conclui uma série.</p>
          )}
        </div>
        {timer !== null && mostrar && (
          <div className="descanso__acoes">
            <Botao
              variante="claro"
              onClick={() => {
                void acrescentar(timer);
              }}
            >
              +30 s
            </Botao>
            <Botao
              onClick={() => {
                void pular();
              }}
            >
              Pular descanso
            </Botao>
          </div>
        )}
      </div>
      <MensagemStatus mensagem={erro === '' ? (fimAnunciado ? 'Descanso terminado' : '') : erro} erro={erro !== ''} />
    </Cartao>
  );
}
