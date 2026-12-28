# Tarefa 31 — Música das catacumbas

Os andares 11 a 20 tocavam as mesmas trilhas da fortaleza. A catacumba ganha um par próprio, sintetizado como o resto.

- Andar normal (`crypt`): mais lenta e vazia, em fá menor com o segundo grau abaixado; ossos, coro oco, tambor e sino
- Mini-chefe e chefe (`cryptBoss`): dança em grupos de três, no mesmo tom, mais rápida
- O ato do andar (`floorAct`) escolhe o par, então no modo infinito as trilhas se alternam com o cenário
- Pausa, melhoria, loja e andar limpo seguem as regras da tarefa 19, com a trilha da catacumba
- Menu, derrota e vitória continuam os mesmos

Critérios de aceite:
- As trilhas novas respeitam o limite de volume da tarefa 19 (nunca acima do pico de `hit`)
- Fecham o laço em compassos inteiros
- Do andar 10 para o 11, uma trilha cruza com a outra

Fora de escopo: trilha própria para cada chefe.
