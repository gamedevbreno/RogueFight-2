# Tarefa 14 — Interface com os personagens

Contexto: os personagens têm arte, mas a escolha de classe ainda mostra brasões e o texto diz
"Mago" para uma personagem que virou Maga. Leia `docs/design.md` e `docs/contratos.md`.

Implemente somente `src/render/hud.ts` (+ testes) e os textos de nome da classe em
`src/entities/mage.ts` e `src/progression/upgrades.ts`:
1. Escolha de classe: personagem animado em `idle` no cartão, ampliado 2x, via `drawSprite` de
   `src/render/sprites.ts`. Bloqueado aparece em silhueta. Sem atlas, fica o brasão atual
2. Tela de morte: o que matou em destaque, com o desenho do inimigo quando houver atlas, e quanto
   falta em fragmentos para o próximo desbloqueio
3. Tela de vitória: personagem em destaque e os upgrades da run
4. Nome "Maga" em todo texto visível. O id `mage` e o save não mudam

Critérios de aceite:
- `layoutButtons` segue como fonte única dos botões, com os mesmos `action` de hoje
- Estado sai idêntico do render (teste de pureza)
- Nenhum texto cortado em 1280x720 e em 1920x1080
- Um save antigo com a classe liberada continua abrindo

A animação de `idle` precisa de um relógio: use `performance.now()` apenas no desenho, com a leitura
isolada em uma função para o teste.

Fora de escopo: `renderer.ts`, regras, preços e números de balanceamento.
