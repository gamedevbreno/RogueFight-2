# Ordem de execução

## Rodada 0 — sozinho

1. `prompts/00-arquiteto.md` no Opus → arquitetura + contratos congelados.
   Sem isso, paralelismo vira retrabalho.

## Rodada 1 — fundação (paralelo, arquivos disjuntos)

- `tarefas/01-engine.md` (Opus) — loop, input, colisão
- `tarefas/02-arena-procedural.md` (Opus) — geração determinística por seed
- `tarefas/03-audio.md` (GPT) — SFX sintetizados, isolado de tudo

## Rodada 2 — gameplay (paralelo)

- `tarefas/04-classe-espadachim.md` (GPT)
- `tarefas/05-classe-mago.md` (GPT)
- `tarefas/06-inimigos.md` (GPT, um agente por inimigo se quiser queimar token)
- `tarefas/07-progressao-save.md` (Opus)

## Rodada 3 — integração

- `tarefas/08-render-hud-menus.md` (GPT) — depende do estado do jogo existir
- Integração da run (você + um agente): ligar módulos, primeira partida jogável

## Rodada 4 — polimento

- `tarefas/09-balanceamento.md` (GPT) — simulação + ajuste de números
- Chefão completo, gamepad, partículas, tela de morte caprichada

## Revisão

Toda tarefa passa por `prompts/99-revisor.md` no modelo oposto antes do merge.
Achado bloqueante volta para quem implementou, na mesma worktree.

## Como queimar token com retorno

- Inimigos: um agente por tipo, cada um com testes de comportamento.
- Upgrades: agente gera 30 candidatos, outro filtra os 20 mais interessantes e
  escreve os testes de empilhamento.
- Balanceamento: agente simula 1.000 runs com bot simples e propõe ajuste de números
  com dados, não achismo.
- Revisão dupla nas partes densas (engine e geração procedural): Opus revisa GPT e
  GPT revisa Opus, você decide os conflitos.


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Rodada 1: 01, 02 e 03 em paralelo; **01b** (combate) quando a 01 terminar.
- Rodada 2: 04, 05, 06, 07 e 08 em paralelo.
- Rodada 3: **11** (integração).
- Rodada 4: 09 e polimento. A 10 pode rodar a qualquer momento.
- Rodada 4 (feita): 09 mediu e propôs números, que esperam decisão; 10 entregou Espadachim e Maga.
- Rodada 5: **12** (impacto e efeitos), **13** (inimigos no Blender, com o Astra) e **14** (interface) em paralelo.
  A 12 e a 13 mexem em trechos diferentes de `src/main.ts`; quem entrar depois resolve o conflito.
- Rodada 6: **15** (gamepad), depois da 14. O balanceamento volta depois da 12, com partidas de verdade.
- Rodada 7: **19** (música), isolada em `src/audio/`, com um botão novo em `hud.ts`.
