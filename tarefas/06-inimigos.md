# Tarefa 06 — Inimigos e chefão (GPT; um agente por tipo, se paralelizar)

Contexto: roguelike 2.5D. Anexados: design.md (tabela de inimigos), contratos.md.
IA decide intenção; dano só via `applyDamage` do combate. Todo ataque tem telegraph
visual de pelo menos 0,4s antes do dano — exponha o estado `telegraph` para o render.

Implemente em `src/entities/enemies/` e `src/ai/behaviors.ts`:
- Perseguidor, Atirador (mantém distância), Tanque (golpe em área telegrafado),
  Explosivo (aviso visual antes de explodir), Invocador (invoca com teto de vivos)
- Chefão com 3 fases por faixa de vida: perseguição, chuva de projéteis,
  invocação + investida telegrafada
- Separação entre inimigos (não empilhar no mesmo ponto)
- Escala por andar: vida e dano multiplicadores vindos de constantes

Critérios de aceite:
- Dado jogador parado, quando atirador age, então mantém distância e atira com telegraph
- Dado explosivo perto do jogador, então entra em aviso antes de explodir (dá tempo de sair)
- Dado chefão abaixo de 66% e 33% de vida, então troca de fase uma única vez cada
- Testes de comportamento por tipo, determinísticos com seed

Fora de escopo: render dos inimigos, spawn/ondas (é do estado da run).


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Um arquivo por tipo em `src/entities/enemies/<tipo>.ts`, exportando um `EnemyDef`.
- `index.ts` e `behaviors.ts` são de um só agente e vêm primeiro; os outros não os editam.
- Inclui mini-boss (fase 5), perseguidor elite (fase 7) e atirador elite (fase 8), como no design.
- Ataque, tiro, invocação e autodestruição saem por `world.commands`.
