import { Suspense, useEffect, useState } from 'react';
import { semearTreinos } from './semente/treinos';
import { AvisoAtualizacao } from './pwa/AvisoAtualizacao';
import { ROTAS } from './rotas';
import { BarraAbas } from './ui/BarraAbas';
import { Botao } from './ui/Botao';
import { Carregando } from './ui/Carregando';
import type { ValorContextoDados } from './ui/contexto';
import { useAgora, useUsarBanco } from './ui/dados';
import { mensagemDoErro } from './ui/erros';
import { LimiteErro } from './ui/LimiteErro';
import { avisarMudanca } from './ui/mudancas';
import { ProvedorDados } from './ui/ProvedorDados';
import { acharRota, caminhoDoHash, navegar, useCaminho } from './ui/caminhos';
import { Roteador } from './ui/Roteador';

type Preparo = 'preparando' | 'pronto' | { readonly erro: string };

/** Cria os 4 treinos da primeira abertura (uma vez) e, nela, começa pelas boas-vindas. */
function Casca() {
  const usar = useUsarBanco();
  const agora = useAgora();
  const caminho = useCaminho();
  const [preparo, setPreparo] = useState<Preparo>('preparando');
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    usar((db) => semearTreinos(db, agora()))
      .then((criou) => {
        if (!ativo) return;
        if (criou) {
          avisarMudanca();
          // Só na primeira abertura de todas: quem já usa o app nunca é levado às boas-vindas.
          if (caminhoDoHash(window.location.hash) === '/') navegar('/montar', { substituir: true });
        }
        setPreparo('pronto');
      })
      .catch((erro: unknown) => {
        if (ativo) setPreparo({ erro: mensagemDoErro(erro, 'abrir os dados do app') });
      });
    return () => {
      ativo = false;
    };
  }, [usar, agora, tentativa]);

  const abas = acharRota(ROTAS, caminho)?.rota.abas === true;

  return (
    <>
      <main className={`conteudo${abas ? ' conteudo--com-abas' : ''}`}>
        {preparo === 'preparando' && <Carregando texto="Abrindo seus treinos…" />}
        {typeof preparo === 'object' && (
          <div className="tela-erro" role="alert">
            <h1 className="cabecalho__titulo">Não foi possível abrir</h1>
            <p>{preparo.erro}</p>
            <Botao
              variante="primario"
              onClick={() => {
                setPreparo('preparando');
                setTentativa((n) => n + 1);
              }}
            >
              Tentar de novo
            </Botao>
          </div>
        )}
        {/* key: ao mudar de tela o limite de erro recomeça (senão uma falha prenderia o app). */}
        {preparo === 'pronto' && (
          <LimiteErro key={caminho}>
            <Suspense fallback={<Carregando />}>
              <Roteador rotas={ROTAS} />
            </Suspense>
          </LimiteErro>
        )}
      </main>
      {preparo === 'pronto' && abas && <BarraAbas caminho={caminho} />}
      <AvisoAtualizacao />
    </>
  );
}

/** O app: provedor de dados + casca. `usar`/`agora` só mudam nos testes. */
export function App(props: Partial<ValorContextoDados>) {
  return (
    <ProvedorDados {...props}>
      <Casca />
    </ProvedorDados>
  );
}
