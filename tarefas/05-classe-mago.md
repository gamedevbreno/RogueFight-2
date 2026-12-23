# Tarefa 05 — Classe Mago (GPT)

Contexto: roguelike 2.5D. Anexados: design.md, contratos.md.

Implemente somente `src/entities/mage.ts` (+ testes):
- Projétil básico na direção da mira, ricocheteia 1 vez em parede, some no segundo impacto
- Mana: custo da habilidade, regeneração **ao acertar** projétil básico (não por tempo)
- Habilidade: explosão em área no cursor, telegraph curto, dano alto, cooldown 5s
- Vida baixa, dano alto; números em constantes nomeadas

Critérios de aceite:
- Dado projétil contra parede, então ricocheteia uma vez com ângulo refletido correto
- Dado acerto de projétil básico, então mana sobe; dado erro, mana não sobe
- Dado mana insuficiente, quando usa habilidade, então nada acontece (sem mana negativa)
- Testes de ricochete, mana e cooldown sem navegador

Fora de escopo: render, upgrades além dos campos expostos.


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Movimento e dash vêm de `updatePlayerBase` (01b); o dash do mago não causa dano (ajuste A2).
- O tiro sai com `bounces` e `tag: "mage.basic"`; a física do ricochete é da 01b.
- Mana sobe ao ler o `hit` correspondente em `world.events`. Começa cheia (A1).
