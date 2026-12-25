# Tarefa 18 — Cenário com modelos

O cenário era a última parte geométrica do combate.

- Piso, medalhão central, parede de borda e obstáculos modelados no Blender
- Um visual por tipo de andar: ardósia (normal), fundição com musgo (mini-boss), obsidiana e ouro (boss)
- Obstáculo e parede montados por peças: começo, período que se repete e fim em cada eixo, sem esticar
- Mapas, colisão e números do jogo não mudam

Critérios de aceite:
- A parte visível do obstáculo é o retângulo de colisão; só a sombra passa dele
- Personagens, projéteis e avisos vermelhos legíveis nos três pisos
- O piso depende só da seed e da posição; a mesma arena é sempre desenhada igual
- Sem o atlas do andar, o desenho geométrico continua funcionando

Medido em 2026-12-25 no navegador do app, em 1920x1080, RTX 3060, com 31 a 38 inimigos: `render()` com a GPU
leva de 1,7 a 2,0 ms por quadro nos três andares, igual ao desenho geométrico. O painel estava oculto, então
não há medida de FPS na tela.
