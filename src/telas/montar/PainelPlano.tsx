/**
 * No Início: o convite para montar o treino (quem ainda não tem perfil nem
 * exercícios) ou para ir ao próximo nível. Fora disso não aparece nada.
 */
import { useId, useState } from 'react';
import { carregarCatalogo } from '../../catalogo/carregar';
import type { EntradaCatalogo } from '../../catalogo/converter';
import { Botao, Cartao, Link, MensagemStatus, mensagemDoErro, useAgora, useGravar, useLeitura } from '../../ui';
import { adiarNivel, lerMontagem, lerOferta, subirNivel, type OfertaDeNivel } from './dados';
import './montar.css';

type Painel =
  | { readonly tipo: 'convite' }
  | { readonly tipo: 'nivel'; readonly oferta: OfertaDeNivel; readonly catalogo: readonly EntradaCatalogo[] }
  | null;

async function lerPainel(db: IDBDatabase, agora: Date): Promise<Painel> {
  const { perfil, temTreinoMontado } = await lerMontagem(db);
  if (perfil === null) return temTreinoMontado ? null : { tipo: 'convite' };
  let catalogo: readonly EntradaCatalogo[] = [];
  const oferta = await lerOferta(db, perfil, agora, async () => (catalogo = await carregarCatalogo()));
  return oferta === null ? null : { tipo: 'nivel', oferta, catalogo };
}

function ProximoNivel({ oferta, catalogo }: { readonly oferta: OfertaDeNivel; readonly catalogo: readonly EntradaCatalogo[] }) {
  const agora = useAgora();
  const gravar = useGravar();
  const idTitulo = useId();
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function responder(acao: (db: IDBDatabase) => Promise<void>): Promise<void> {
    setOcupado(true);
    try {
      await gravar(acao);
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'salvar a resposta'));
      setOcupado(false);
    }
  }

  const n = oferta.trocas.length;
  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="cartao__titulo">
        Quer ir para o nível {oferta.nivel}?
      </h2>
      <p className="cartao__texto">
        {oferta.motivo === 'tempo'
          ? 'Você já está há cerca de 3 meses neste nível.'
          : 'A carga parou de subir em boa parte dos exercícios.'}{' '}
        Os exercícios mudam, os movimentos e o número de séries continuam. As anotações dos exercícios trocados saem; o
        histórico fica guardado.
      </p>
      <details>
        <summary className="montar__resumo">{n === 1 ? 'Ver a troca' : `Ver as ${String(n)} trocas`}</summary>
        <ul className="montar__trocas">
          {oferta.trocas.map((troca) => (
            <li key={troca.ligacao_id}>
              {troca.treino}: {troca.de.p} → <strong>{troca.para.p}</strong>
            </li>
          ))}
        </ul>
      </details>
      <MensagemStatus erro mensagem={erro} />
      <div className="montar__botoes">
        <Botao
          variante="primario"
          disabled={ocupado}
          onClick={() => {
            void responder((db) => subirNivel(db, oferta.nivel, catalogo, agora()));
          }}
        >
          Ir para o nível {oferta.nivel}
        </Botao>
        <Botao
          variante="texto"
          disabled={ocupado}
          onClick={() => {
            void responder((db) => adiarNivel(db, agora()));
          }}
        >
          Agora não
        </Botao>
      </div>
    </Cartao>
  );
}

export function PainelPlano() {
  const agora = useAgora();
  const idTitulo = useId();
  const leitura = useLeitura('painel-plano', (db) => lerPainel(db, agora()));
  // O painel é um extra: se a leitura falhar, o Início segue sem ele.
  if (leitura.estado !== 'pronto' || leitura.dados === null) return null;
  if (leitura.dados.tipo === 'nivel') {
    return <ProximoNivel key={leitura.dados.oferta.nivel} oferta={leitura.dados.oferta} catalogo={leitura.dados.catalogo} />;
  }
  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="cartao__titulo">
        Quer um treino pronto?
      </h2>
      <p className="cartao__texto">Diga seu nível, os dias e o que quer priorizar. Ou monte o seu, do seu jeito.</p>
      <Link para="/montar" className="botao botao--secundario botao--bloco">
        Montar para mim
      </Link>
    </Cartao>
  );
}
