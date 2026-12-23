# Tarefa 07 — Progressão e save (Opus)

Contexto: roguelike 2.5D. Anexados: design.md, contratos.md.

Implemente somente `src/progression/upgrades.ts` e `src/progression/save.ts`:
- Pool de ~20 upgrades empilháveis com raridade; sorteio de 3 opções sem repetir
  na mesma oferta; peso por raridade
- Aplicação de upgrade como função pura sobre os atributos do jogador (testável)
- Meta-progressão: fragmentos, desbloqueios (classe, pool, vida inicial, dash extra)
- Save versionado em localStorage; load tolerante a save corrompido ou de versão antiga

Critérios de aceite:
- Dado pool, quando sorteia 10.000 ofertas, então distribuição por raridade bate com os pesos
- Dado upgrade empilhado 3x, então efeito acumula conforme a regra declarada dele
- Dado save corrompido, quando carrega, então começa limpo com aviso, sem travar o jogo
- Testes de sorteio (seed fixa), empilhamento e migração de save

Fora de escopo: tela de escolha de upgrade (é do render/HUD).
