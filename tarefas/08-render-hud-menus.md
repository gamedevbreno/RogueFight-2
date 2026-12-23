# Tarefa 08 — Render, HUD e menus (GPT)

Contexto: roguelike 2.5D Canvas. Anexados: design.md, contratos.md. Render só lê
estado, nunca altera.

Implemente somente `src/render/renderer.ts` e `src/render/hud.ts`:
- Arena, obstáculos, entidades ordenadas por Y (efeito 2.5D), sombra elíptica sob cada entidade
- Telegraph de ataque inimigo visível e distinto por tipo (cor/forma)
- HUD: vida, mana/cooldowns, andar, essência, fragmentos; barra do chefão
- Telas: menu, escolha de classe, escolha de upgrade (1 de 3), loja, pausa,
  morte (o que matou, tempo, andar, desbloqueios), vitória
- Formas geométricas e paleta consistente; sem asset externo

Critérios de aceite:
- Dado estado qualquer, quando renderiza, então estado sai idêntico (teste de pureza)
- Dado 300 entidades, então render mantém 60fps em máquina comum (sem alocação por frame no caminho quente)
- Dado telegraph ativo, então é visível antes do dano (conferência visual guiada no resumo)

Fora de escopo: lógica de jogo, input além dos botões de menu.


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Pode começar na rodada 2: `GameState` já está definido.
- `layoutButtons` é a fonte única dos botões; o jogo testa o clique nela.
- Avisos vêm de `world.zones` (enquanto `elapsed < delay`) e de `enemy.telegraph`.
- Aceite um `SpriteAtlas` opcional por classe; sem ele, desenhe a forma geométrica.
