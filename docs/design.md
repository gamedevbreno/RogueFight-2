# Design — Roguelike 2.5D

## Pilares

1. **Combate rápido e legível**: o jogador sempre sabe por que tomou dano.
2. **Run curta, decisão constante**: 10–20 min por run, escolha de upgrade a cada andar.
3. **Morte ensina**: tela de morte mostra o que matou, quanto tempo durou, o que desbloquear.

## Estrutura da run

- Andares procedurais em arena fechada com obstáculos; limpou a arena, a escolha de melhoria abre sozinha.
- A cada 10 andares, o chefão derrotado deixa um portal onde caiu: entrar nele encerra o andar.
- A cada andar: escolha 1 de 3 upgrades (dano, vida, dash, projétil extra, etc.).
  Além das que mudam números, dez têm efeito próprio: crítico, explosão ao abater, runa no dash, segunda chance...
- **Fase 5: mini-boss** (versão reforçada de um inimigo comum, com 1 mecânica nova).
- **Fase 10: boss de verdade** (3 fases, arena própria, barra de vida). Vencê-lo cura tudo e leva à catacumba.
- **Fases 11 a 20: catacumba**, com arena e inimigos próprios, mini-boss na 15 e boss final na 20 = fim da run.
  Vencer abre modo infinito opcional com escala contínua e mini-boss/boss alternando a cada 5.
- Tipos de inimigo **surgem ao longo das fases** (tabela abaixo); nunca despejar todos de uma vez.
- Moeda da run (essência), ganha por inimigo morto, compra itens em loja a cada 3 andares.
- Cura: item na loja (30% da vida) 30% ao vencer o mini-boss e toda a vida ao vencer o boss.
  Duas melhorias também curam: Sede de Sangue (por abate) e Segunda Chance (uma vez por run).
- Após receber dano, o jogador fica 0,5s invulnerável.
- Morte: perde upgrades e essência; mantém meta-moeda (fragmentos) para desbloqueios permanentes.
  Desistir pela pausa conta como morte.
- Fragmentos: 1 por andar limpo, 5 no mini-boss, 15 no boss, salvos ao limpar o andar.
- Dificuldades de 1 a 5: vencer na mais alta liberada abre a seguinte. Cada nível dá aos inimigos +15% de vida e
  +10% de dano; o mini-boss paga +2 fragmentos e o boss, +5.

## Classes

### Espadachim (espada/dash)
- Ataque corpo a corpo em arco, combo de 3 golpes, terceiro empurra.
- Dash com i-frames curtos e cooldown; dash atravessando inimigo causa dano pequeno.
- Habilidade: giro de lâmina (dano em área ao redor, cooldown longo).
- Vida média, velocidade alta. Recompensa agressividade.

### Mago (magia)
- Projétil básico com mira no mouse, ricocheteia 1 vez em parede.
- Habilidade: explosão em área no cursor, custo de mana.
- Mana começa a run cheia, não recarrega entre andares e regenera ao acertar projétil
  básico (recompensa mira, não espera). O projétil básico não custa mana.
- Dash com i-frames, sem dano.
- Vida baixa, dano alto. Recompensa posicionamento.

### Arqueiro (arco)
- Flecha rápida que atravessa um inimigo, sem ricochete e sem mana.
- Dash com i-frames, sem dano; por 3 s, a próxima flecha causa o dobro e atravessa todos.
- Habilidade: chuva de flechas no cursor, em cinco ondas.
- Vida baixa. Recompensa alternar dash e tiro.

### Lutadora (punhos)
- Três socos muito rápidos, de alcance menor que o da espada; o terceiro empurra.
- Cada soco que acerta adianta a habilidade, uma vez por soco.
- Habilidade: Punho Meteoro, salto com i-frames até o cursor que bate em área ao pousar. Conta como dash para as cartas.
- Vida média, a mais veloz. Recompensa ficar colada no inimigo.

## Inimigos

| Inimigo | Surge | Comportamento | Papel |
|---|---|---|---|
| Perseguidor | Fase 1 | Corre até o jogador, ataca corpo a corpo | Pressão básica |
| Atirador | Fase 2 | Mantém distância, projétil lento telegrafado | Força movimento |
| Explosivo | Fase 3 | Corre e explode ao chegar perto, com aviso visual | Prioridade de alvo |
| Tanque | Fase 4 | Lento, muita vida, golpe em área telegrafado | Controle de espaço |
| **Mini-boss** | **Fase 5** | Tanque colossal com investida telegrafada + invocação de explosivos | Primeiro teste da build |
| Invocador | Fase 6 | Fica longe, invoca perseguidores em intervalos | Alvo de valor |
| Perseguidor elite | Fase 7 | Perseguidor rápido com dash próprio | Pressão avançada |
| Atirador elite | Fase 8 | Rajada de 3 projéteis em leque | Controle de espaço avançado |
| **Boss** | **Fase 10** | 3 fases: perseguição, chuva de projéteis, invocação + investida | Teste da primeira metade |
| Lanceiro de Ossos | Fase 11 | Estocada longa e estreita | Alcance corpo a corpo |
| Bombardeiro de Almas | Fase 12 | Joga almas por cima das paredes, uma à frente de quem foge | Força mudar de rumo |
| Ceifador | Fase 13 | Varre um lado e depois o outro | Força trocar de lado |
| **Colosso de Ossos** | **Fase 15** | Varredura dupla, grade de faixas alternadas, crânios e invocação de lanceiros | Teste de posição |
| Carpideira | Fase 16 | Cruz de faixas no chão, centrada no jogador | Controle de espaço |
| **Rei Lich** | **Fase 20** | 3 fases: cruzes e almas, anéis de projéteis, estrela + invocação | Teste final da run |

Regra de legibilidade: todo ataque inimigo tem telegraph visual (cor/forma) de pelo
menos 0,4s antes do dano. Sem dano instantâneo sem aviso.

## Progressão

- Upgrades da run: ~20 itens empilháveis com raridade (comum/raro/épico).
  Um upgrade pode ser exclusivo de uma classe (ex.: projétil extra, só mago).
- Meta-progressão: desbloquear classe, upgrades novos no pool, vida inicial +1 nível (+10 de vida, base
  na casa de 100), dash extra. Compra na tela de menu.
- Espadachim começa livre; mago custa cerca de 2 runs curtas em fragmentos. Arqueiro e Lutadora, 25 cada.
- Também permanentes: essência inicial, troca de cartas, carta antes do andar 1 e um golpe fatal perdoado por run.
- Save em `localStorage`: meta-moeda, desbloqueios, melhor andar, runs jogadas, tempo total, dificuldade.

## Técnica

- TypeScript + Canvas 2D (sem engine pesada; 2.5D é sprite com sombra e ordenação por Y).
- Loop com timestep fixo (60 Hz) e interpolação de render.
- ECS leve próprio ou objetos com componentes — decisão do Arquiteto, registrada.
- Sem dependência de rede; build estático, roda abrindo o HTML (build em script clássico, sem módulo ES) ou via Vite.
- Teclado + mouse; gamepad se sobrar tempo (você tem o GameSir Cyclone 2).
- Celular: controles de toque, deitado; mira automática quando o dedo não arrasta o botão.
- Áudio: WebAudio com sons sintetizados (sem arquivo externo) — hit, dash, morte, upgrade.
  Música original em laço: menu, andar normal e mini-boss/boss, com um par próprio para a catacumba; mais baixa em pausa, melhoria e loja;
  encerramento curto na derrota e na vitória.
- Personagens jogáveis em **estilo anime** (ver `docs/arte-anime.md`): modelo no Blender
  via MCP, renderizado como spritesheet para o Canvas — o jogo continua 2.5D leve

## Fora de escopo

- Multiplayer, conta/login, ranking online
- Mobile/touch
