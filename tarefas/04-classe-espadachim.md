# Tarefa 04 — Classe Espadachim (GPT)

Contexto: roguelike 2.5D. Anexados: design.md, contratos.md. Engine e combate já
existem pelos contratos; programe contra as interfaces, não contra a implementação.

Implemente somente `src/entities/swordsman.ts` (+ testes):
- Movimento com aceleração e atrito; velocidade base maior que a do mago
- Combo de 3 golpes em arco na direção da mira; terceiro golpe empurra (knockback)
- Dash com i-frames de 0,25s, cooldown 1,2s; atravessar inimigo no dash causa dano
- Habilidade: giro de lâmina, dano em área ao redor, cooldown 8s
- Todos os números em constantes nomeadas no topo do arquivo (balanceamento depois)

Critérios de aceite:
- Dado dash ativo, quando recebe dano, então dano é ignorado durante os i-frames
- Dado terceiro golpe, quando acerta, então inimigo recebe knockback mensurável
- Dado cooldown do dash, quando tenta dashar de novo antes, então nada acontece
- Testes de combo, i-frames e cooldown sem navegador

Fora de escopo: render do personagem, upgrades (só exponha os campos que upgrades alteram).


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Movimento, dash e i-frames comuns vêm de `updatePlayerBase` (01b). Aqui ficam combo, dano do dash e giro.
- Ataques saem por `world.commands`; teste a lista de comandos.
- Leia `player.stats`, para os upgrades funcionarem.
