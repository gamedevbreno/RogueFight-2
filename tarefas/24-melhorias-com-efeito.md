# Tarefa 24 — Melhorias com efeito próprio

Com 20 andares, a run oferece o dobro de escolhas, e todas as 23 melhorias só mudavam números. Entram dez que mudam
o jeito de jogar.

- Comuns: Olho Clínico (crítico), Pele de Pedra (menos dano recebido)
- Raras: Golpe de Misericórdia (mais dano em quem está quase morto), Sede de Sangue (vida por abate),
  Rastro Rúnico (runa onde o dash começou), Retaliação (onda ao sofrer dano)
- Épicas: Última Chama (abatidos explodem), Segunda Chance (perdoa um golpe fatal por run),
  Lâmina de Vento (Espadachim: onda no terceiro corte), Eco Arcano (Maga: a explosão se repete)

Critérios de aceite:
- Efeitos pedidos por `commands`, em `entities/perks.ts`; dano resolvido em `combat/damage.ts`
- Sem a melhoria, nada muda na simulação nem no consumo do acaso
- Nenhuma carta decide a run sozinha, e as duas classes vencem em proporção parecida

Fora de escopo: desbloqueios permanentes novos e ícones próprios nas cartas.
