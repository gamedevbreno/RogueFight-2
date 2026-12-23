# Tarefa 02 — Arena procedural (Opus)

Contexto: roguelike 2.5D. Anexados: design.md, contratos.md.

Implemente somente `src/world/generator.ts` e `src/world/arena.ts`:
- `generateArena(seed, floor)` determinístico: mesma seed + andar = mesma arena
- Arena retangular com paredes, obstáculos internos, ponto de spawn do jogador,
  pontos de spawn de inimigos longe do jogador, saída que abre ao limpar a arena
- Dificuldade escala com o andar: mais obstáculos e spawns, sem fechar caminho

Critérios de aceite:
- Dadas 1.000 seeds, quando gera, então 100% das arenas têm caminho do spawn à saída
  (prove com BFS no teste)
- Dado mesma seed e andar, quando gera duas vezes, então arenas idênticas
- Nenhum spawn de inimigo a menos de 200px do spawn do jogador
- RNG próprio com seed (mulberry32 ou similar), proibido `Math.random`

Fora de escopo: render da arena, comportamento de inimigo.


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- O RNG fica em `src/core/rng.ts` (com `deriveSeed`), também seu.
- O BFS considera o raio do jogador: corredor estreito demais não conta como caminho.
- Fases de mini-boss e boss têm arena mais aberta (`floorKind`).
