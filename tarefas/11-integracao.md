# Tarefa 11 — Integração (Opus)

Contexto: roguelike 2.5D. Anexados: design.md, contratos.md, arquitetura.md (seção 4).
Depende de 01 a 08.

Implemente somente (+ testes):
- `src/game/step.ts` — um tick, na ordem exata de contratos.md
- `src/game/run.ts` — andares, ondas por orçamento (`firstFloor`, `spawnCost`), modo infinito
- `src/game/state.ts` — máquina de estados e ações de interface
- `src/main.ts`, `index.html`, `vite.config.ts` — montagem e build que abre por `file://`

Critérios de aceite:
- Dada mesma seed e mesma sequência de input, então o estado final é idêntico
- Toda transição do diagrama tem teste; transição inexistente é ignorada
- Dado jogador e boss mortos no mesmo tick, então o resultado é morte
- Dado andar limpo, então os fragmentos são salvos uma única vez
- `stepWorld` roda em Node, sem DOM (a tarefa 09 depende disso)
- `dist/index.html` aberto com duplo clique inicia o jogo

Fora de escopo: números de balanceamento, arte.
