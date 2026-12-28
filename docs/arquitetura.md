# Arquitetura — entrega do Arquiteto

Estado: **aprovada e congelada** em 2026-12-23, com os ajustes A1–A12.
A fonte de verdade dos tipos é [`src/core/types.ts`](../src/core/types.ts); as regras de uso estão em [`contratos.md`](contratos.md).

## 1. Validação dos contratos

### O que travava o paralelismo

| # | Problema no rascunho | Correção |
|---|---|---|
| 1 | `combat/damage.ts` e `projectiles.ts` não tinham tarefa. As tarefas 04, 05 e 06 dependem deles | Nova tarefa **01b** |
| 2 | `game/state.ts` e `run.ts` só apareciam como "integração" | Nova tarefa **11** |
| 3 | Classe e IA precisariam chamar o combate pronto para serem testadas | Elas só escrevem em `world.commands`. O teste confere a lista, sem combate real |
| 4 | Todos os agentes de inimigo editariam `behaviors.ts` | Um arquivo por inimigo; `behaviors.ts` fica só com blocos comuns |
| 5 | Dash e movimento são das duas classes, mas estavam só no espadachim | `entities/player.ts`, na 01b |
| 6 | RNG estava dentro do gerador, mas IA, upgrades e loja também usam | `core/rng.ts`, na 02 |
| 7 | Cada agente criaria seu `package.json` | Já criado; ninguém mais altera |

### O que faltava nos tipos

- `World`, `Arena`, `Player`, `Enemy`, `Projectile`, `UpgradeDef`, `SaveData` e `GameState` eram citados, mas não definidos.
- **Posição anterior** (`prevPos`): sem ela não há interpolação nem colisão varrida.
- **`impulse` separado de `vel`**: se fossem o mesmo campo, a IA apagaria o knockback no tick seguinte.
- **Quem matou** (`sourceKind`, `tag`): a fonte pode já ter morrido quando a tela de morte aparece.
- **Clique em menu**: o render não pode alterar estado. `layoutButtons` devolve os botões, o render desenha e o jogo testa o clique.

### O que estava ambíguo

- **`dash: boolean`** podia ser "segurado" ou "apertou agora". Agora cada campo de `InputState` diz qual é.
- **`aim` no mundo** exige câmera, que não existia. Entrou `Camera`.
- **Profundidade 2.5D**: a simulação é um plano sem achatamento. 200 px são 200 px em qualquer direção.
- **`contact`**: encostar não causa dano. O tipo vale só para investida avisada.
- **`engine.ts`** estava no contrato, mas não na tarefa 01. Foi removido.

## 2. Decisão: objetos com componentes, sem ECS

São poucas entidades (centenas, não dezenas de milhares) e poucos tipos, então o ganho de cache de um ECS não aparece, enquanto o custo aparece em cada tarefa: consultas, registro de componentes e depuração indireta. Uso objetos simples com campos compartilhados (`Entity`), comportamento em definições (`EnemyDef`, `PlayerClassDef`) e uma fila de comandos entre quem decide e quem executa. Só projéteis, que são muitos e vivem pouco, recebem tratamento especial: um pool fixo.

**Inimigo novo:** um arquivo novo e uma linha no registro.

```ts
// src/entities/enemies/sniper.ts
export const SNIPER: EnemyDef = {
  kind: "sniper", name: "Franco-atirador", rank: "normal",
  firstFloor: 9, spawnCost: 4, radius: 14, baseHp: 30, essence: 5,
  visual: { shape: "diamond", color: "#7fd1ff", scale: 1 },
  update(e, world, _dt) {
    keepDistance(e, world.player.pos, 400, 600, 120);
    // para atacar: world.commands.push({ type: "area", attack: { ..., delay: 0.8 } })
  },
};

// src/entities/enemies/index.ts
export const ENEMY_DEFS = [/* ... */, SNIPER];
```

Nada muda em `core/`, `combat/`, `render/` ou `game/`: o diretor de ondas lê `firstFloor` e `spawnCost`, o render lê `visual` e a tela de morte lê `name`.

## 3. Pastas e donos

| Arquivo | Tarefa | Rodada |
|---|---|---|
| `src/core/types.ts`, `constants.ts`, `package.json`, `tsconfig.json` | Arquiteto | 0 |
| `src/core/loop.ts`, `input.ts`, `camera.ts`, `collision.ts` | 01 | 1 |
| `src/core/rng.ts`, `src/world/generator.ts`, `arena.ts` | 02 | 1 |
| `src/audio/sfx.ts` | 03 | 1 |
| `src/combat/damage.ts`, `areas.ts`, `projectiles.ts`, `src/entities/player.ts` | **01b** | 1, após a 01 |
| `src/entities/swordsman.ts` | 04 | 2 |
| `src/entities/mage.ts` | 05 | 2 |
| `src/ai/behaviors.ts`, `src/entities/enemies/index.ts` | 06, um só agente, primeiro | 2 |
| `src/entities/enemies/<tipo>.ts` | 06, um agente por tipo | 2 |
| `src/progression/upgrades.ts`, `save.ts` | 07 | 2 |
| `src/render/renderer.ts`, `hud.ts` | 08 | 2 (os tipos já bastam) |
| `src/game/step.ts`, `run.ts`, `state.ts`, `src/main.ts`, `index.html`, `vite.config.ts` | **11** | 3 |
| `tools/sim/` | 09 | 4 |
| `src/render/sprites.ts` | Arquiteto | 5 |
| `src/render/effects.ts` | 12 | 5 |
| `src/render/scenery.ts`, `tools/sprites/cenario.py`, `public/sprites/scenery*` | 18 | 5 |
| `public/sprites/` de inimigos, `art/blender/` | 13 | 5 |
| `src/audio/music.ts`, `tracks.ts` | 19, 31 | 7 |
| `public/sprites/` (PNG + JSON `SpriteAtlas`) | 10 | livre |

Cada teste fica ao lado do arquivo (`x.test.ts`) e tem o mesmo dono.

**Dependências:** nenhuma em runtime. Em desenvolvimento: TypeScript (contratos verificados), Vite (servidor e build) e Vitest (testes sem navegador, com a mesma configuração do Vite).

## 4. Máquina de estados

```mermaid
stateDiagram-v2
  [*] --> menu
  menu --> unlocks: desbloqueios
  unlocks --> menu: voltar
  menu --> classSelect: jogar
  classSelect --> menu: voltar
  classSelect --> playing: escolher classe
  classSelect --> upgrade: escolher classe, com Herança
  playing --> pause: Esc ou perda de foco
  pause --> playing: continuar
  pause --> death: desistir
  playing --> death: hp = 0
  playing --> victory: entrou no portal do boss da fase 20
  playing --> upgrade: arena limpa, após 0,9 s
  upgrade --> shop: andar múltiplo de 3
  upgrade --> playing: próximo andar (ou o 1, com Herança)
  shop --> playing: próximo andar
  victory --> upgrade: continuar no infinito
  victory --> menu: encerrar
  death --> classSelect: tentar de novo
  death --> menu
```

| Estado | Atualiza | Desenha |
|---|---|---|
| `menu` | botões | título, progresso, fragmentos, aviso de save |
| `unlocks` | compra de desbloqueios | fragmentos e desbloqueios |
| `classSelect` | botões | cartões das classes, com cadeado se bloqueada; dificuldade, depois da primeira vitória |
| `playing` | `stepWorld`, câmera, `run.time` | mundo e HUD |
| `upgrade` | botões ou teclas 1–3 | mundo parado, 3 cartões, troca de cartas |
| `shop` | botões | mundo parado, itens, essência |
| `pause` | botões | mundo parado, menu |
| `death` | botões e a animação do corpo | mundo parado, o que matou, tempo, andar, o que dá para desbloquear |
| `victory` | botões | mundo parado, resumo, opção de infinito |

- O mundo **só** avança em `playing`. Trocar de tela descarta as bordas de input, para o clique do cartão não virar ataque.
- Se jogador e boss morrem no mesmo tick, vale a morte.
- Limpo o andar, a melhoria abre após `FLOOR_CLEAR_DELAY`, e nessa pausa o jogador não toma dano.
- Nos andares de chefão (10, 20, 30...), a morte dele remove os invocados e abre `world.portal`. Entrar nele leva à vitória na fase 20 (`FINAL_FLOOR`) e à melhoria nos outros.

## 5. Riscos técnicos

**1. Muitos projéteis.** O gargalo costuma ser o coletor de lixo e a colisão de todos contra todos.
Defesas: pool fixo de 1024 (cheio, descarta o tiro), grade espacial de 64 px refeita a cada tick, e funções quentes que escrevem em `out` em vez de alocar. Meta a medir na 01b: 1000 projéteis e 300 entidades em menos de 4 ms por tick.

**2. Colisão em alta velocidade.** Um projétil a 1200 px/s anda 20 px por tick e pode pular um inimigo ou uma quina.
Defesas: `castCircle` e `sweptCircleHit` testam o trajeto, não o ponto final. `MoveResult.normal` dá o ricochete correto. O dash é uma área que acompanha o jogador, com `hitIds` para acertar cada alvo uma vez.

**3. Seed.** Com um RNG único, um sorteio a mais na IA mudaria todos os mapas seguintes.
Defesas: `deriveSeed` cria uma sequência independente por uso (`"arena"`, `"ai"`, `"waves"`, `"offers"`, `"shop"`) e andar. A simulação não usa `Math.random`, `Date` nem o `dt` real. A grade devolve candidatos por id, para a ordem não variar.
Limite: `Math.sin` e similares podem variar entre navegadores. A garantia é a mesma seed no mesmo motor JS; a arena deve usar só aritmética simples.

## 6. Furos do design e ajustes aprovados

Já incorporados ao `design.md`. Os números são ponto de partida para a tarefa 09.

| # | Furo | Ajuste |
|---|---|---|
| **A1** | A mana inicial do mago não é definida | Começa a run cheia e passa de andar como está. O tiro básico é grátis, então nunca trava |
| **A2** | O mago não tem dash descrito, mas o input, os upgrades e a meta-progressão contam com ele | Mago tem dash com i-frames e **sem dano** |
| **A3** | Não existe cura em 10 andares | Item de cura na loja (30% da vida) e cura de 30% ao vencer o mini-boss |
| **A4** | Vários golpes juntos matam sem leitura, contra o pilar 1 | 0,5 s de invulnerabilidade após receber dano |
| **A5** | Ganho de essência e fragmentos não definido | Essência por inimigo (`EnemyDef.essence`). Fragmentos: 1 por andar limpo, 5 no mini-boss, 15 no boss, salvos ao limpar o andar |
| **A6** | "Desbloquear classe" com só duas classes | Espadachim livre; mago custa o equivalente a cerca de 2 runs curtas |
| **A7** | Não há tela para gastar fragmentos | Fica no `menu`, sem estado novo |
| **A8** | "Vida inicial +1": 1 de quanto? | +1 nível = +10 de vida, com vida base na casa de 100 |
| **A9** | "Projétil extra" não serve ao espadachim | Upgrade pode ser restrito por classe (`UpgradeDef.classes`) |
| **A10** | Desistir pela pausa não é definido | Conta como morte |
| **A11** | "Roda abrindo o HTML": o build padrão do Vite usa módulo ES, que o navegador bloqueia em `file://` | A tarefa 11 gera um script clássico (IIFE) no build |
| **A12** | README diz "chefão a cada 5 andares"; o design diz mini-boss na 5 e boss na 10. A tarefa 06 omite mini-boss e elites | Vale o design; a 06 passa a incluir os três |

Também: em `design.md`, a linha dos personagens anime está em "Fora de escopo", mas descreve algo **dentro** do escopo. Foi movida para "Técnica".
