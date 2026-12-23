# Tarefa 01b — Combate e base do jogador (Opus)

Contexto: roguelike 2.5D. Anexados: design.md, contratos.md, `src/core/types.ts`.
Depende da 01 (colisão).

Implemente somente (+ testes):
- `src/combat/damage.ts` — `applyDamage` e `killEntity`
- `src/combat/areas.ts` — aviso, dano, área que acompanha a fonte, cancelamento
- `src/combat/projectiles.ts` — pool fixo, ricochete, perfuração
- `src/entities/player.ts` — aceleração, atrito, dash com i-frames, recargas

Critérios de aceite:
- Dado alvo com `invuln > 0`, quando recebe dano, então `hp` não muda e sai `blocked`
- Dado área inimiga com aviso menor que 0,4s, então `addArea` lança erro
- Dada área ativa por vários ticks, então cada alvo é atingido uma vez
- Dada fonte morta durante o aviso com `cancelOnSourceDeath`, então não há dano
- Dado projétil a 3000px/s, então não atravessa inimigo nem parede
- Dado ricochete, então o ângulo refletido está correto e `bounces` diminui
- Dado pool cheio, então o tiro é descartado sem erro
- Dados 1000 projéteis e 300 entidades, então o tick de combate fica abaixo de 4ms
  (meça e informe a máquina; não transforme em teste que falha por lentidão)

Fora de escopo: ataques de cada classe, IA, render.
