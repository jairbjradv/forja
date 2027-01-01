# Forja — cada série conta

Forja é um app pessoal (PWA) para registrar treinos de academia no celular, iPhone ou Android.
Está **em construção**: esta versão é só a fundação técnica.

Endereço: <https://jairbjradv.github.io/forja/>

## Privacidade

- Os dados ficam **só no seu celular**, no armazenamento do navegador.
- Sem conta, sem login, sem servidor, sem rastreamento.
- Depois da primeira visita, o app funciona offline.

## Como instalar

- **iPhone (Safari):** abra o endereço acima → toque em **Compartilhar** → **Adicionar à Tela de Início**.
- **Android (Chrome):** abra o endereço acima → menu **⋮** → **Instalar app**.

Quando sair uma versão nova, o app mostra "Nova versão disponível" e só atualiza quando você tocar
em **Atualizar** — nunca recarrega sozinho no meio de um treino.

## Desenvolvimento

Requer Node 24 (ver `.nvmrc`).

```sh
npm ci              # instala as dependências exatas do package-lock.json
npm run dev         # servidor de desenvolvimento
npm run lint        # ESLint (zero avisos)
npm run typecheck   # TypeScript
npm test            # Vitest com cobertura
npm run build       # build de produção em dist/
npm run check:dist  # verifica CSP e ausência de scripts inline no build
npm run preview     # serve o build em http://localhost:4173/forja/
npm run icons       # regenera os ícones PNG a partir de public/favicon.svg
npm run catalogo -- <pasta>  # regenera catálogo e desenhos (fontes fora do repositório)
```

Segurança: o app se recusa a rodar dentro de outro site (iframe). A origem
`jairbjradv.github.io` é compartilhada por todos os projetos GitHub Pages da conta,
então não publique outro projeto Pages nela sem domínio próprio.

## Licença

Copyright (C) 2026 jairbjradv e colaboradores.
Distribuído sob a **GNU AGPL-3.0-or-later** — ver [LICENSE](LICENSE).
Créditos e licenças de terceiros (Everkinetic, free-exercise-db, openGym, React, Workbox) estão em
[NOTICE.md](NOTICE.md).

Ilustrações: [Everkinetic](https://github.com/everkinetic/data), de Greg Priday,
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), modificadas (ver `NOTICE.md`).
Ficam em `public/desenhos/`, sob a licença própria delas (não a AGPL do código).
