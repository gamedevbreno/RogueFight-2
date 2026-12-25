# Tarefa 17 — Melhoria automática

Pedido do usuário depois de jogar: ter que andar até o portal para receber a melhoria era chato.

- O portal sai dos andares comuns; limpo o andar, a melhoria abre sozinha após 0,9 s
- Nessa pausa o jogador não toma dano: andar vencido não se perde para um projétil no ar
- Os mapas da mesma seed continuam iguais; loja a cada 3 andares não muda
- A cada 10 andares, o chefão derrotado deixa um portal onde caiu. Entrar nele dá a vitória na fase 10 e a melhoria no infinito; os fragmentos já caem na morte dele

Critérios de aceite:
- A tela abre sem o jogador se mover
- Os fragmentos do andar são pagos uma única vez
- Um clique de ataque que sobrou não escolhe um cartão
