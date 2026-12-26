# Tarefa 27 — Melhorias na pausa

Com 20 andares e mais de 30 cartas, não dava para rever a build no meio da partida.

- A pausa ganha um painel com cada melhoria da run: raridade, pilhas (e se está no máximo) e efeito
- Ataques de inimigo que saem do chão, longe dele, têm `DamageKind` próprio (`ground`): a tela de derrota diz
  "ataque no chão", não "golpe corpo a corpo" (cruzes do Rei Lich e da Carpideira, grade do Colosso, onda do mini-chefe)

Critérios de aceite:
- Todas as melhorias de uma classe cabem no painel ao mesmo tempo
- Dano, área e tempo dos ataques não mudam

Fora de escopo: ícones de carta e controles de toque.
