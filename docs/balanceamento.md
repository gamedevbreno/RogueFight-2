# Balanceamento

## Tarefa 26: Arqueiro e Lutadora (aplicado)

Vitórias em 300 seeds por célula (11001 a 11300; margem de uns 5 pontos).

| Classe | Médio, normal | Bom, normal | Bom, tudo comprado, dificuldade 3 | Idem, 5 |
|---|---|---|---|---|
| Espadachim | 3% | 21% | 36% | 5% |
| Maga | 8% | 15% | 49% | 11% |
| Arqueiro | 6% | 22% | 60% | 22% |
| Lutadora | 3% | 20% | 56% | 12% |

Sem desbloqueios as quatro se equivalem. Com tudo comprado as novas ficam à frente: aproveitam melhor as cartas e a
vida extra. O Arqueiro na dificuldade 5 é o caso mais folgado. O bot só usa o dash para fugir, então o tiro forte de um
jogador deve render mais que isto. Dados: `tools/sim/resultados/classes-26-*.json`.

## Tarefa 25: progressão permanente e dificuldades (aplicado)

Vitórias do bot bom com **todos** os desbloqueios no máximo, em 300 seeds por linha (10001 a 10300; margem de uns 6
pontos). Sem nenhum desbloqueio, na normal, são 21% e 17% (seeds 9001 a 9300).

| Dificuldade | Espadachim | Maga | Tempo de combate na vitória |
|---|---|---|---|
| Normal | 99% | 96% | 13 a 15 min |
| 1 | 88% | 90% | 14 a 16 min |
| 2 | 63% | 69% | 15 a 17 min |
| 3 | 35% | 47% | 16 a 19 min |
| 4 | 15% | 28% | 16 a 19 min |
| 5 | 7% | 17% | 17 a 18 min |

Quem compra tudo passa pela normal quase sem risco; as dificuldades devolvem o desafio. O bot não troca cartas, então
o peso de Segunda Olhada não aparece aqui. Compras parciais e o bot médio não foram medidos.
Repetir: `node tools/sim/run.mjs --skill bom --meta tudo --difficulty 3`. Dados: `tools/sim/resultados/progressao-25-*.json`.

## Tarefa 24: melhorias com efeito próprio (aplicado)

"Antes" são as seeds 7001 a 7400 na versão anterior. "Agora" repete essas seeds e soma uma conferência em outras 400
(8001 a 8400). Margem de uns 5 pontos.

| Vitórias | Antes | Agora, mesmas seeds | Agora, seeds novas |
|---|---|---|---|
| Espadachim, bom | 12% | 18% | 21% |
| Maga, bom | 20% | 18% | 14% |
| Espadachim, médio | 1% | 4% | 3% |
| Maga, médio | 10% | 8% | 8% |

Sede de Sangue com 1 de vida por abate levava o espadachim de 4% para 22% sozinha; ficou com metade. O Lich derrota
só 3% a 4% dos espadachins do bot bom que chegam nele, contra 19% antes; das magas, 23% a 30%.
Dados: `tools/sim/resultados/melhorias-24-*.json`.

## Tarefa 23: andares 11 a 20 (aplicado)

A vitória passou para o andar 20. Medido em 400 seeds novas (7001 a 7400), com margem de uns 5 pontos, maior
onde poucas runs chegam.

| | Espadachim, bom | Maga, bom | Espadachim, médio | Maga, médio |
|---|---|---|---|---|
| Passam do andar 10 | 25% | 41% | 5% | 24% |
| Vencem a run | 12% | 20% | 1% | 10% |
| Vencem, de quem passou do 10 | 48% | 50% | 16% | 42% |
| Tempo de combate na vitória | 14,6 min | 13,3 min | 12,8 min | 13,1 min |

Na primeira medição, metade morria nos andares 11 e 12 sofrendo pouco dano: chegava do chefão quase sem vida.
Por isso vencer o chefão cura tudo. Depois disso, o Colosso derrota de 14% a 30% de quem chega nele, e o Lich, de
19% a 42%. Os andares 16 a 19 derrotam pouco o bot bom (0% a 3%).
O modo infinito não foi simulado. Dados: `tools/sim/resultados/andares-23-*.json`.

## Tarefa 22: onda de fendas do mini-chefe (aplicado)

Golpe novo: três fendas em leque, com 20 de dano, aviso de 0,7 s e mais 0,1 s por círculo, a cada 6 s.
Mesmas 400 seeds da tarefa 21 (5001 a 5400), com margem de uns 5 pontos.

| | Espadachim antes | Espadachim agora | Maga antes | Maga agora |
|---|---|---|---|---|
| Vitórias, bot bom | 26% | 23% | 40% | 42% |
| Vitórias, bot médio | 4% | 6% | 34% | 29% |
| Dano no andar 5, bot bom (em vidas) | 0,01 | 0,07 | 0,05 | 0,07 |
| Morrem no andar 5, bot médio | 6% | 10% | 2% | 4% |

Na primeira versão o contador só andava no tempo livre, e a onda quase nunca saía contra o espadachim.
O bot bom ainda perde pouca vida nessa luta. Dados: `tools/sim/resultados/onda-22-*.json`.

## Tarefa 21: chefes e Atirador elite (aplicado)

O usuário terminou a run sem morrer. Os dois chefes caíam em cerca de 15 s e o mini-chefe quase não acertava ninguém.

| Ajuste | Antes | Agora |
|---|---|---|
| Mini-chefe: vida base | 450 | 1000 |
| Mini-chefe: aviso da pancada | 0,9 s | 0,6 s |
| Mini-chefe: aviso da investida | 0,9 s | 0,65 s |
| Mini-chefe: pausa após atacar | 1 s | 0,7 s |
| Mini-chefe: tempo entre investidas | 3 s | 2 s |
| Chefão: vida base | 800 | 1600 |
| Chefão: dano da chuva | 14 | 11 |
| Atirador elite: dano por projétil | 11 | 9 |
| Atirador elite: intervalo entre rajadas | 1,5 s | 2 s |

Medido em 400 seeds novas (5001 a 5400), que não serviram para escolher os números. Margem de uns 5 pontos.

| Bot bom | Espadachim antes | Espadachim agora | Maga antes | Maga agora |
|---|---|---|---|---|
| Vitórias | 28% | 26% | 61% | 40% |
| Morrem no andar 9 (de quem chega) | 53% | 30% | 9% | 6% |
| Morrem no chefão | 27% | 57% | 27% | 54% |
| Tempo no andar do mini-chefe | 14 s | 29 s | 11 s | 25 s |
| Tempo no andar do chefão | 19 s | 31 s | 17 s | 27 s |

Com o bot médio, as vitórias vão de 12% para 4% (espadachim) e de 54% para 34% (maga): 88% dos espadachins que
chegam ao chefão perdem. Para quem joga como esse bot, o chefão pode ter ficado duro demais com o espadachim.
O mini-chefe continua leve para o bot bom (0,01 e 0,05 vida de dano).

Os números de vida e dano valem também no modo infinito, que não foi simulado.
Dados: `tools/sim/resultados/chefes-21-*.json`.

## Tarefa 20: maga (aplicado)

Jogando, o usuário achou o espadachim bom e a maga forte demais. Só a maga mudou; inimigos, chefes e
espadachim ficaram como estavam.

| Maga | Antes | Agora |
|---|---|---|
| Dano do tiro básico | 24 | 20 |
| Intervalo entre tiros | 0,3 s | 0,4 s |
| Vida | 70 | 60 |

O dano por segundo do tiro cai de 80 para 50, abaixo dos cortes do espadachim (78), que precisa chegar perto.
Reduzir só a explosão (90 para 60) deixava 83,2% de vitórias, e só a mana por acerto (5 para 3), 85,0%:
a força vinha do tiro. Por isso explosão e mana não mudaram.

| Vitórias da maga | Antes | Agora |
|---|---|---|
| Bot médio, 1.000 runs | 83,6% | 47,0% |
| Bot bom, 500 runs | 92,0% | 60,0% |

Em 500 seeds novas, o bot médio vence 51,4%. O espadachim continua com 12,3% (médio) e 22,0% (bom), então pelo
bot a maga ainda é a classe mais fácil. O bot joga mal de perto; quanto ainda falta reduzir se decide jogando.
Dados: `tools/sim/resultados/maga-20-medio.json`.

## Tarefa 09: proposta geral

**Situação: aplicada em parte**, com outros números, nas tarefas 20 e 21. A vida do espadachim não mudou.
As medidas abaixo são de antes delas.

## Resumo

Hoje o bot de habilidade média vence 12% das runs com o espadachim e 83% com o mago. O mini-boss quase não
causa dano e o boss cai em 13 a 15 s. A proposta leva as vitórias a 27% e 39%, com o boss durando 24 a 28 s
e sendo a principal causa de morte.

## Como foi medido

- `tools/sim/` roda o jogo real, sem render: menu, andares, cartas, loja, mini-boss e boss. O texto da tarefa pedia
  `stepWorld` direto, mas as ondas, a economia e as telas ficam uma camada acima; por isso usa `updateGame`.
- 1.000 runs por classe, seeds 1 a 1000, sem desbloqueios permanentes. Repetir dá o mesmo arquivo, byte a byte.
- O bot tem limites de pessoa. Médio: reage em 0,22 s mais um atraso sorteado (0,15 s em média) e erra a mira
  em cerca de 5°. Bom: 0,18 s, 0,07 s e 3°.
- As cartas são escolhidas ao acaso, para poder compará-las. Quem escolhe bem deve ir melhor que o bot.
- A proposta foi escolhida com as seeds 1 a 200 e conferida nas seeds 1 a 1000 e em 500 novas.

O bot não é uma pessoa. As comparações entre antes e depois são mais confiáveis que os valores absolutos.

## Antes e depois (1.000 runs, bot médio)

| | Espadachim antes | Espadachim proposta | Mago antes | Mago proposta |
|---|---|---|---|---|
| Vitórias | 11,9% | 27,4% | 83,1% | 38,9% |
| Andar médio | 8,90 | 9,67 | 9,92 | 9,75 |
| Morrem no andar 8 (de quem chega) | 32,6% | 4,1% | 1,5% | 2,7% |
| Morrem no andar 9 | 65,1% | 23,7% | 4,8% | 7,8% |
| Morrem no boss | 49,1% | 62,3% | 11,3% | 55,3% |
| Dano recebido no mini-boss (vidas) | 0,02 | 0,16 | 0,00 | 0,04 |
| Tempo no andar do boss | 0:15 | 0:28 | 0:13 | 0:24 |
| Tempo médio de combate por run | 3:26 | 4:18 | 3:59 | 4:57 |

| Golpe fatal mais comum | Antes | Proposta |
|---|---|---|
| Espadachim | rajada do Atirador elite 57,5%, Atirador 14,9%, chuva do boss 11,5% | chuva do boss 55,5%, Atirador elite 17,4%, Atirador 10,2% |
| Mago | chuva do boss 58,6%, Atirador elite 25,4%, Atirador 7,1% | chuva do boss 72,0%, Atirador elite 8,7%, Atirador 4,4% |

Conferência com 500 seeds novas (vitórias):

| Bot | Espadachim antes | Espadachim proposta | Mago antes | Mago proposta |
|---|---|---|---|---|
| Médio | 13,2% | 30,4% | 85,8% | 41,6% |
| Bom | 24,6% | 68,8% | 90,6% | 57,4% |

O mago fica um pouco melhor para o bot médio e o espadachim para o bom.

## Ajustes propostos

A última coluna retira só aquele ajuste da proposta (200 runs, bot médio). Com todos, nas mesmas 200 seeds, são
29,0% e 38,5%. A margem é de cerca de 7 pontos para mais ou para menos.

| Ajuste | De | Para | Dado que justifica | Sem ele: espadachim / mago |
|---|---|---|---|---|
| Atirador elite: dano por projétil | 11 | 8 | causa 57,5% das mortes do espadachim | 14,0% / 33,5% |
| Atirador elite: intervalo entre rajadas | 1,5 s | 2,3 s | o mesmo | (medido junto) |
| Espadachim: vida | 100 | 140 | 32,6% morrem no andar 8 e 65,1% no 9 | 4,0% / 38,5% |
| Mago: dano do projétil básico | 24 | 17 | 83,1% de vitórias | 29,0% / 62,5% |
| Mago: vida | 70 | 60 | o mesmo | 29,0% / 46,5% |
| Boss: vida base | 800 | 1600 | o andar dele dura 13 a 15 s, com três fases | 59,5% / 72,0% |
| Boss: dano da chuva | 14 | 11 | com o dobro da vida, a chuva pesaria demais | 19,0% / 25,0% |
| Mini-boss: vida base | 450 | 900 | dano recebido de 0,02 e 0,00 vida; ninguém morre nele | 33,0% / 39,0% |
| Mini-boss: aviso da pancada | 0,9 s | 0,6 s | o mesmo | (medido junto) |
| Mini-boss: aviso da investida | 0,9 s | 0,65 s | o mesmo | (medido junto) |

Todos os avisos continuam acima do mínimo de 0,4 s do design. Os ajustes do mini-boss quase não mudam as
vitórias: servem para ele ser um teste, e mesmo assim o mago ainda passa quase ileso.

## Cartas

Com escolha ao acaso, a frequência só reflete o sorteio. O que compara cartas é a primeira escolha da run
(39 a 101 runs por carta, margem de uns 10 pontos ou mais).

| | Mais escolhidas | Menos escolhidas | Mais vitórias como 1ª carta (hoje) | Menos vitórias como 1ª carta (hoje) |
|---|---|---|---|---|
| Espadachim | Fúria, Foco, Coração de Gigante | Passo Fantasma, Tempestade de Aço | Tempestade de Aço 27%, Mãos Rápidas 22% | Impacto 4%, Corte Veloz 5%, Amplitude 6% |
| Mago | Mãos Rápidas, Fôlego, Vitalidade | Projétil Extra, Passo Fantasma | Vitalidade 93%, Perfuração 90%, Projétil Extra 90% | Fluxo Arcano, Reservatório, Passos Leves e Amplitude 73% |

Impacto, Corte Veloz e Amplitude continuam entre as mais fracas do espadachim com a proposta (19%, 16% e 14%).
Vale observar, mas a amostra é pequena demais para propor mudança.

## O que números sozinhos não resolvem

- **Duração.** O bot luta 4 a 5 min por run; o design pede 10 a 20 min. Subir o orçamento das ondas em 40% só
  acrescentou cerca de 35 s e aumentou as mortes antes do boss. Uma pessoa é mais lenta e ainda lê cartas e loja,
  então falta o tempo de uma run real antes de decidir.
- **Texto do mago.** O menu promete "muito dano". Com 17 por projétil, o básico fica abaixo do espadachim; a
  explosão (90) continua a mais forte do jogo.
- **Modo infinito** não foi simulado. Mini-boss e boss mais resistentes também valem lá.

## Repetir

```
node tools/sim/run.mjs --out tools/sim/resultados/antes-medio.json
node tools/sim/run.mjs --variant tools/sim/variantes/proposta.json --out tools/sim/resultados/proposta-medio.json
```

O primeiro comando mede o jogo atual. A variante só se aplica ao código anterior às tarefas 20 e 21.
