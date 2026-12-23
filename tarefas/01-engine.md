# Tarefa 01 — Engine (Opus)

Contexto: roguelike 2.5D TypeScript + Canvas. Anexados: design.md, contratos.md
(congelados pelo Arquiteto).

Implemente somente:
- `src/core/loop.ts` — timestep fixo 60 Hz, acumulador, interpolação de render,
  pausa quando a aba perde foco (sem salto de tempo ao voltar)
- `src/core/input.ts` — teclado (WASD/setas), mouse (mira + botões), produz `InputState`
- `src/core/collision.ts` — colisão círculo-círculo e círculo-parede da arena,
  grade espacial simples para broad-phase

Critérios de aceite:
- Dado frame de 100ms, quando o loop roda, então no máximo 5 updates de 16,6ms e o
  resto é descartado (sem espiral da morte)
- Dado entidade a 600px/s contra parede, quando atualiza, então não atravessa a parede
- Dado 300 entidades, quando colisão roda, então broad-phase evita O(n²) ingênuo
- Testes unitários de loop e colisão rodando sem navegador (Vitest ou equivalente)

Fora de escopo: render, entidades, IA. Entregue resumo + arquivos + como rodar os testes.


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Inclui também `src/core/camera.ts`. As assinaturas estão nos esqueletos.
- `InputState` distingue segurado e borda: borda vale em um único tick e não se perde em quadro sem update.
