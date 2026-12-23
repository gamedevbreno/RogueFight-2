# Tarefa 09 — Balanceamento com simulação (GPT)

Contexto: jogo jogável de ponta a ponta. Anexados: design.md e as constantes de
todas as classes/inimigos/upgrades.

Não ajuste no achismo. Entregue:
1. Bot simples que joga sozinho (move, ataca, dasha ao ver telegraph) rodando o
   núcleo do jogo sem render, com seed controlada.
2. Simulação de 1.000 runs por classe: distribuição de andar alcançado, causa de
   morte mais comum, tempo médio de run, upgrades mais/menos escolhidos.
3. Proposta de ajuste de números com o dado que justifica cada mudança
   (ex.: "explosivo mata em 38% das runs antes do andar 5; dano -20% ou aviso +0,2s").
4. Aplique só os ajustes aprovados pelo humano; rode a simulação de novo e compare.

Critérios de aceite:
- Simulação reproduzível: mesma seed, mesmo resultado agregado
- Nenhuma mudança de número sem dado correspondente no relatório
- Relatório em Markdown com tabelas antes/depois


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- O bot roda `stepWorld` direto. Código em `tools/sim/`.
