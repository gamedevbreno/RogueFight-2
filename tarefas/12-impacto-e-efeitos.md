# Tarefa 12 — Impacto e efeitos visuais

Contexto: roguelike 2.5D no Canvas, já jogável. O combate funciona, mas quase não reage: o
inimigo atingido não pisca, quem morre some no mesmo quadro e a tela não responde ao golpe.
Leia `docs/design.md`, `docs/contratos.md` e `src/render/renderer.ts`.

Implemente somente (+ testes):
- `src/render/effects.ts` (novo): estado visual próprio, fora de `GameState`
- `src/render/renderer.ts`: desenho dos efeitos
- `src/main.ts`: só a chamada de `effects` depois de `updateGame`

Entrega:
1. Brilho branco curto (cerca de 0,08 s) no inimigo atingido
2. Partículas no acerto, na morte, no ricochete e na explosão, na cor de quem sofreu
3. Número de dano que sobe e some; cor diferente para o dano no jogador
4. Tremor de câmera: fraco ao sofrer dano, forte na morte de mini-boss e boss
5. Rastro no dash
6. Leitura do jogador no meio do grupo: hoje o Espadachim, azul-escuro, some no piso escuro e
   atrás dos inimigos. Proponha contorno ou silhueta visível e mostre uma captura

Critérios de aceite:
- `effects` lê `world.events` uma vez por tick; `GameState` sai idêntico (teste de pureza)
- Partículas e números em pool de tamanho fixo, sem alocação por quadro
- 300 entidades e 200 partículas: tempo de `render` no máximo 20% acima do atual em `demo.html`
- Aviso de ataque inimigo continua legível por cima de qualquer efeito
- Andar novo ou run nova começa sem efeito antigo
- Resultado da simulação idêntico com e sem efeitos. `Math.random` só aqui

Fora de escopo: congelar o jogo no golpe (hitstop, mexe no tick), `hud.ts`, sons, números de
balanceamento.
