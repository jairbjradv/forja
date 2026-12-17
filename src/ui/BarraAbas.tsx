import { useAgora, useLeitura } from './dados';
import { Link } from './Link';
import { treinoDaAba } from '../sessao/hoje';

interface Props {
  /** Caminho atual (para marcar a aba da tela). */
  readonly caminho: string;
}

/** Barra de abas da fase 1: Início, Treino e Ajustes. */
export function BarraAbas({ caminho }: Props) {
  const agora = useAgora();
  const treino = useLeitura('aba-treino', (db) => treinoDaAba(db, agora()));
  const destinoTreino = treino.estado === 'pronto' && treino.dados !== null ? `/treino/${encodeURIComponent(treino.dados)}` : '/';

  const abas = [
    { rotulo: 'Início', para: '/', atual: caminho === '/' },
    { rotulo: 'Treino', para: destinoTreino, atual: caminho.startsWith('/treino') },
    { rotulo: 'Ajustes', para: '/ajustes', atual: caminho === '/ajustes' },
  ];

  return (
    <nav className="abas" aria-label="Principal">
      {abas.map((aba) => (
        <Link key={aba.rotulo} para={aba.para} className="abas__item" {...(aba.atual ? { 'aria-current': 'page' as const } : {})}>
          {aba.rotulo}
        </Link>
      ))}
    </nav>
  );
}
