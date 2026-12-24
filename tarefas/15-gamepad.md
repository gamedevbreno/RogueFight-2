# Tarefa 15 — Gamepad

Contexto: o jogo usa teclado e mouse. O controle de referência é o GameSir Cyclone 2, em modo
XInput. Depende da 14, porque as duas mexem em `hud.ts`.

Implemente somente `src/core/input.ts`, `src/game/state.ts`, `src/render/hud.ts` (+ testes):
- Analógico esquerdo move, direito mira. RT ataca, A ou RB dá dash, LT usa a habilidade, Start pausa
- Sem o analógico direito, a mira segue o movimento. Zona morta de 0,2, com escala contínua
- Menus: direcional move o foco entre os botões de `layoutButtons`, A confirma, B volta
- O último dispositivo usado decide a mira; mexer no mouse devolve o controle a ele

Antes de implementar, proponha ao Arquiteto onde fica o foco do menu: ele não existe hoje em
`GameState`, e isso muda contrato.

Critérios de aceite:
- Uma run completa sem tocar em teclado ou mouse
- Desconectar o controle durante o combate abre a pausa
- Teclado e mouse funcionam como antes (testes atuais passam sem alteração)
- A Maga acerta a explosão no ponto mirado com o analógico, com alcance definido em constante

Fora de escopo: remapear botões, vibração.
