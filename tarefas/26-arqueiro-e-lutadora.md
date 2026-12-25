# Tarefa 26 — Arqueiro e Lutadora

Duas classes novas, pedidas pelo dono do jogo: um homem arqueiro e uma mulher de curto alcance, que luta com socos.

- **Arqueiro** (`archer`): flechas atravessam um inimigo; a primeira depois do dash causa o dobro e atravessa todos;
  chuva de flechas na mira
- **Lutadora** (`fighter`): três socos rápidos e curtos; cada soco que acerta adianta a recarga do Punho Meteoro, um
  salto até a mira que bate em área ao pousar
- Cada uma custa 25 fragmentos (total dos desbloqueios: 337) e tem cartas próprias
- Modelos em `tools/sprites/herois.py`, golpes em `tools/sprites/ataques.py`

Critérios de aceite:
- Na normal e sem desbloqueios, as quatro classes vencem em proporção parecida na simulação
- Espadachim e Maga não mudam
- As quatro aparecem no menu e na escolha de classe, com silhueta quando bloqueadas

Fora de escopo: controles de toque e ícones de carta.
