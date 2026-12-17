import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { gravarTimer, lerTimer } from "../../dados/estadoLocal";
import { excluir, listarAtivos, obter } from "../../dados/repositorio";
import { idTreinoSemente, semearTreinos } from "../../semente/treinos";
import {
  finalizarSessao,
  iniciarSessao,
  sessaoEmAndamento,
} from "../../sessao/sessao";
import { bancoDeTeste, primeiro } from "../../test/dados";
import { exercicioNoTreino, registrarSerie } from "../../test/treinos";
import { SEGUNDA, renderizar } from "../../test/ui";
import { concluido } from "./dados";
import { TelaTreino } from "./TelaTreino";

const UPPER_A = idTreinoSemente(0);
const LOWER_A = idTreinoSemente(1);

async function bancoComTreino() {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  const supino = await exercicioNoTreino(banco, UPPER_A, "Supino máquina", {
    planejadas: 3,
    ordem: 0,
  });
  const remada = await exercicioNoTreino(banco, UPPER_A, "Remada baixa", {
    planejadas: 2,
    ordem: 1,
  });
  return { banco, supino, remada };
}

function iniciar(banco: IDBDatabase) {
  return iniciarSessao(
    banco,
    { treinoId: UPPER_A, energia: 3, reduzir_5: false, pulou_checkin: false },
    SEGUNDA,
  );
}

describe("TelaTreino sem sessão", () => {
  it("lista os exercícios na ordem do treino, com link para cada um, e oferece Começar treino", async () => {
    const { banco, supino } = await bancoComTreino();
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Upper A" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Treino de hoje")).toBeInTheDocument();
    const itens = within(
      screen.getByRole("region", { name: "Exercícios" }),
    ).getAllByRole("listitem");
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent("Supino máquina");
    expect(itens[0]).toHaveTextContent("0 de 3 séries válidas");
    expect(itens[1]).toHaveTextContent("Remada baixa");
    expect(within(primeiro(itens)).getByRole("link")).toHaveAttribute(
      "href",
      `#/treino/${UPPER_A}/exercicio/${supino.exercicio.id}`,
    );
    expect(
      screen.getByRole("link", { name: "Começar treino" }),
    ).toHaveAttribute("href", `#/treino/${UPPER_A}/checkin`);
    expect(
      screen.queryByRole("button", { name: "Finalizar treino" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "+ Adicionar exercício" }),
    ).toHaveAttribute("href", `#/treino/${UPPER_A}/adicionar`);
  });

  it("treino vazio explica e não oferece Começar", async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await renderizar(<TelaTreino treinoId={LOWER_A} />, { banco });
    expect(
      await screen.findByText(/ainda não tem exercícios/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Começar treino" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Treino")).toBeInTheDocument();
    expect(
      screen.getByText("Adicione exercícios para começar."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Toque em Começar treino/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/0 de 0/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Progresso do treino" }),
    ).not.toBeInTheDocument();
  });

  it("treino inexistente mostra aviso e link para o início", async () => {
    await renderizar(<TelaTreino treinoId="nao-existe" />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Treino não encontrado",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Início" }),
    ).toHaveAttribute("href", "#/");
  });

  it("treino excluído também some", async () => {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await excluir(banco, "treino", LOWER_A, SEGUNDA);
    await renderizar(<TelaTreino treinoId={LOWER_A} />, { banco });
    expect(
      await screen.findByText("Treino não encontrado"),
    ).toBeInTheDocument();
  });

  it("exercício excluído do catálogo some da lista", async () => {
    const { banco, remada } = await bancoComTreino();
    await excluir(banco, "exercicio", remada.exercicio.id, SEGUNDA);
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await screen.findByText("Supino máquina");
    expect(screen.queryByText("Remada baixa")).not.toBeInTheDocument();
  });
});

describe("TelaTreino com sessão em andamento", () => {
  it("conta só as séries válidas da sessão, mostra progresso e liga os exercícios à tela de série", async () => {
    const { banco, supino, remada } = await bancoComTreino();
    const sessao = await iniciar(banco);
    await registrarSerie(banco, sessao.id, supino.exercicio.id, "valida");
    await registrarSerie(banco, sessao.id, supino.exercicio.id, "valida");
    await registrarSerie(banco, sessao.id, supino.exercicio.id, "aquecimento");
    const excluida = await registrarSerie(
      banco,
      sessao.id,
      supino.exercicio.id,
      "valida",
    );
    await excluir(banco, "serie", excluida.id, SEGUNDA);
    await registrarSerie(banco, sessao.id, remada.exercicio.id, "valida");
    await registrarSerie(banco, sessao.id, remada.exercicio.id, "valida");

    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await screen.findByText(/Supino máquina/);
    expect(
      screen.getByText("1 de 2 exercícios concluídos"),
    ).toBeInTheDocument();
    expect(screen.getByText("4 de 5 séries válidas")).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "Séries válidas feitas" }),
    ).toHaveAttribute("value", "4");
    const linkSupino = screen.getByRole("link", { name: /Supino máquina/ });
    expect(linkSupino).toHaveAttribute(
      "href",
      `#/treino/${UPPER_A}/exercicio/${supino.exercicio.id}`,
    );
    expect(linkSupino).toHaveTextContent(
      "2 de 3 séries válidas · Em andamento",
    );
    expect(
      screen.getByRole("link", { name: /Remada baixa/ }),
    ).toHaveTextContent("Concluído");
    expect(
      screen.queryByRole("link", { name: "Começar treino" }),
    ).not.toBeInTheDocument();
  });

  it("séries de uma sessão antiga não entram na conta", async () => {
    const { banco, supino } = await bancoComTreino();
    const velha = await iniciar(banco);
    await registrarSerie(banco, velha.id, supino.exercicio.id);
    await finalizarSessao(banco, velha.id, SEGUNDA);
    await iniciar(banco);
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    expect(
      await screen.findByText("0 de 5 séries válidas"),
    ).toBeInTheDocument();
  });

  it("Finalizar treino pede confirmação; confirmar encerra a sessão e volta ao início", async () => {
    const usuario = userEvent.setup();
    const { banco } = await bancoComTreino();
    await iniciar(banco);
    await gravarTimer(banco, {
      iniciado_em_ms: SEGUNDA.getTime(),
      duracao_ms: 90_000,
    });
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await usuario.click(
      await screen.findByRole("button", { name: "Finalizar treino" }),
    );
    const dialogo = screen.getByRole("dialog", { name: "Finalizar o treino?" });
    expect(dialogo).toHaveAccessibleDescription(/0 de 5 séries válidas/);
    await usuario.click(
      within(dialogo).getByRole("button", { name: "Finalizar treino" }),
    );
    await waitFor(async () => {
      expect(await sessaoEmAndamento(banco, UPPER_A, SEGUNDA)).toBeNull();
    });
    await waitFor(() => {
      expect(window.location.hash).toBe("#/");
    });
    expect(await lerTimer(banco, SEGUNDA.getTime())).toBeNull();
  });

  it('"Continuar treinando" fecha o diálogo e não encerra a sessão', async () => {
    const usuario = userEvent.setup();
    const { banco } = await bancoComTreino();
    await iniciar(banco);
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    const botao = await screen.findByRole("button", {
      name: "Finalizar treino",
    });
    await usuario.click(botao);
    await usuario.click(
      screen.getByRole("button", { name: "Continuar treinando" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(botao).toHaveFocus();
    expect(await sessaoEmAndamento(banco, UPPER_A, SEGUNDA)).not.toBeNull();
  });

  it("mostra o erro se a sessão não pôde ser encerrada", async () => {
    const usuario = userEvent.setup();
    const { banco } = await bancoComTreino();
    const sessao = await iniciar(banco);
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await usuario.click(
      await screen.findByRole("button", { name: "Finalizar treino" }),
    );
    await excluir(banco, "sessao", sessao.id, SEGUNDA);
    await usuario.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Finalizar treino",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não encontrei este registro",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("remover exercício do treino", () => {
  it("pede confirmação, remove de forma lógica, anuncia e leva o foco à lista", async () => {
    const usuario = userEvent.setup();
    const { banco, supino } = await bancoComTreino();
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await usuario.click(
      await screen.findByRole("button", {
        name: "Remover Supino máquina do treino",
      }),
    );
    const dialogo = screen.getByRole("dialog", { name: "Remover do treino?" });
    expect(dialogo).toHaveAccessibleDescription(
      /Supino máquina sai deste treino/,
    );
    await usuario.click(
      within(dialogo).getByRole("button", { name: "Remover" }),
    );
    await waitFor(() => {
      expect(screen.queryByText("Supino máquina")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Supino máquina saiu do treino.",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Exercícios" }),
    ).toHaveFocus();
    const ligacao = await obter(banco, "treino_exercicio", supino.ligacaoId);
    expect(ligacao?.excluido).toBe(true);
    // O exercício em si continua no catálogo.
    expect(
      (await listarAtivos(banco, "exercicio")).map((e) => e.nome),
    ).toContain("Supino máquina");
  });

  it("cancelar não remove nada", async () => {
    const usuario = userEvent.setup();
    const { banco } = await bancoComTreino();
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await usuario.click(
      await screen.findByRole("button", {
        name: "Remover Remada baixa do treino",
      }),
    );
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("Remada baixa")).toBeInTheDocument();
    expect(await listarAtivos(banco, "treino_exercicio")).toHaveLength(2);
  });

  it("se a remoção falhar, mostra o erro e mantém a lista", async () => {
    const usuario = userEvent.setup();
    const { banco, supino } = await bancoComTreino();
    await renderizar(<TelaTreino treinoId={UPPER_A} />, { banco });
    await usuario.click(
      await screen.findByRole("button", {
        name: "Remover Supino máquina do treino",
      }),
    );
    await excluir(banco, "treino_exercicio", supino.ligacaoId, SEGUNDA); // outra aba já removeu
    await usuario.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Remover",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não encontrei este registro",
    );
  });
});

describe("concluido", () => {
  it("só conclui com plano e séries suficientes", () => {
    expect(concluido({ planejadas: 0, feitas: 5 })).toBe(false);
    expect(concluido({ planejadas: 3, feitas: 2 })).toBe(false);
    expect(concluido({ planejadas: 3, feitas: 3 })).toBe(true);
    expect(concluido({ planejadas: 3, feitas: 4 })).toBe(true);
  });
});
