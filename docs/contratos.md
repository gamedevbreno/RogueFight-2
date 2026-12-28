# Contratos entre módulos

Estado: **congelado** em 2026-12-23. Só o Arquiteto muda, e toda mudança gera aviso às tarefas dependentes.

- Tipos: [`src/core/types.ts`](../src/core/types.ts)
- Constantes compartilhadas: [`src/core/constants.ts`](../src/core/constants.ts)
- Assinaturas: os esqueletos em `src/`. Quem implementa troca o corpo, não a assinatura.
- Donos: tabela na seção 3 de [`arquitetura.md`](arquitetura.md)

## Quem pode importar o quê

| Módulo | Pode importar |
|---|---|
| `core/` | só `core/` |
| `world/`, `progression/`, `audio/` | `core/` |
| `combat/` | `core/` |
| `ai/` | `core/`, `world/`, `entities/enemies/index.ts` |
| `entities/` | `core/`, `ai/` (inimigos), `entities/player.ts` (classes) |
| `render/` | `core/`; só leitura de `progression/upgrades.ts` (`META_UNLOCKS`, `UPGRADES`, `isClassUnlocked`) e de `audio/sfx.ts` (`isMuted`, `isMusicOn`) |
| `game/` | todos |

Ninguém importa `game/`. `entities/`, `ai/` e `render/` não importam `combat/`.
`ai/behaviors.ts` e `enemies/index.ts` se importam em ciclo: só use o outro **dentro de funções**, nunca no topo do arquivo.

## Ordem de um tick (`stepWorld`)

1. Copia `pos` para `prevPos` e esvazia `commands`.
2. `PlayerClassDef.update`, `updatePerks` (melhorias que reagem a eventos), depois `updateEnemy` de cada inimigo. Leem `events` do tick anterior e escrevem em `commands`.
3. Esvazia `events`.
4. Executa os comandos `area`, `projectile` e `spawnEnemy`.
5. Move entidades com `vel + impulse` via `moveCircle` e atenua `impulse`.
6. Refaz a grade.
7. `updateAreas`, depois `updateProjectiles`. O dano passa por `applyDamage`, que gera `events`.
8. Executa os comandos `kill`, remove mortos, avalia o fim do andar (`clearedAt`).

`commands` e `events` continuam legíveis depois do tick: `game/` os usa para sons, essência e tela de morte.

## Regras

- **Dano**: só `combat/` reduz `hp`. Classe e IA pedem por `commands`.
- **Movimento**: classe e IA escrevem `vel`; só `stepWorld` escreve `pos`.
- **Bomba lançada**: `AreaAttack.launch` diz de onde a bomba sai e quando. É só desenho; o dano segue `delay`. Use `requestBombard`.
- **Aviso**: área inimiga com `delay < 0,4 s` lança erro em `addArea`. Para projétil inimigo, a IA preenche `enemy.telegraph` por pelo menos 0,4 s antes de atirar, e o teste da 06 cobre isso.
- **Classes**: a ordem das telas é `CLASS_IDS`. No Arqueiro, `comboStep` 1 = tiro forte pronto; na Lutadora, `anim.time` do ataque começa no trecho do soco da vez.
- **Mana**: o mago procura em `events` um `hit` com `tag` `"mage.basic"`.
- **Invulnerabilidade**: `applyDamage` ignora alvo com `invuln > 0` e gera `blocked`.
- **Render**: nunca altera `GameState`.
- **Controle**: `InputState.pad` só existe quando o controle foi o último dispositivo usado. `game/` o traduz em `aim` (posição do jogador + direção × `PAD_AIM_RANGE`, sem passar da borda da arena) antes de `stepWorld`; classes não leem `pad`.
- **Toque**: `InputState.touch` só existe quando a tela de toque foi o último dispositivo usado. `core/touch.ts` guarda a posição dos botões e o que cada dedo faz; `game/` calcula a mira (arrasto, ou o inimigo mais próximo) e a copia em `GameState.touch` para o HUD. `sample()` recebe se o jogo está em combate: fora dele, toque é clique.
- **Foco do menu**: `GameState.pad.focus` é um índice em `layoutButtons`. Só `game/` o altera; volta ao primeiro botão habilitado a cada troca de tela. O render só destaca.
- **Desconexão**: `pad.lost` abre a pausa em "playing" e é ignorado nas outras telas.
- **Morte**: o mundo para e só `player.anim` avança; o painel de derrota aparece após `DEATH_SCENE`.
- **Sprites**: `render/sprites.ts` guarda os atlas por `ClassId` ou `EnemyKind`; sem atlas, vale a forma geométrica. São oito direções, múltiplas de 45°; a mira e o dano continuam em qualquer ângulo.
- **Ataques**: `render/attacks.ts` escolhe o modelo pela forma, pelo tipo e pelo time da área, e pelo `tag` do projétil. Ataque inimigo novo já ganha um modelo; o aviso continua sendo a forma no chão, e golpe inimigo fica sob os personagens.
- **Ícones**: `render/icons.ts` guarda um por `UpgradeDef.id`, em vetor. Melhoria nova precisa do seu: um teste cobra. Sem ele, o HUD desenha a gema da raridade.
- **Cenário**: `render/scenery.ts` monta a arena uma vez, num canvas à parte, com o atlas de `arena.kind`; sem ele, vale o desenho geométrico. O obstáculo desenhado é o próprio retângulo de colisão. O piso sai de `arena.seed`, sem sorteio.
- **Câmera**: passa da arena só em cima e embaixo, por `HUD_TOP` e `HUD_BOTTOM`; o HUD de combate cabe nessas faixas.
- **Ondas**: `World.waves` guarda quem ainda vai entrar; só `game/` o usa.
- **Acaso**: a simulação usa só `world.rng` ou `createRng(deriveSeed(...))`. `Math.random` é permitido apenas em efeito visual ou sonoro.
- **Música**: `src/main.ts` chama `updateMusic` a cada quadro com a tela, o `arena.kind`, se `clearedAt` já foi marcado e o ato (`floorAct`), que escolhe entre as trilhas da fortaleza e as da catacumba; o áudio nunca recebe `GameState`. Partituras em `audio/tracks.ts`; o pior caso de uma trilha soma no máximo o pico de `hit`, para os golpes ficarem por cima.
- **Preferências de áudio**: `AUDIO_KEY` guarda `volume`, `muted` e `music`; só `audio/sfx.ts` lê e grava. Campo ausente vale o padrão.
- **Save**: versionado; versão desconhecida ou corrompida vira save limpo com aviso. Campo novo opcional na leitura não muda a versão.
- **Dificuldade**: `World.difficulty` vem da run e entra em `createEnemy`, inclusive para invocados. `save.maxDifficulty` só sobe em `winRun`.
- **Upgrades**: atributos sempre recalculados da base com `computeStats`, nunca acumulados sobre o valor atual.
- **Melhorias com efeito**: as explosões saem de `entities/perks.ts`; crítico, execução, redução de dano e segunda chance, de `combat/damage.ts`. Só gasta `world.rng` quem tem a melhoria. `Player.wards` passa de um andar para o outro.
- **Precisa mudar um contrato?** Pare e descreva o caso ao Arquiteto; não contorne com campo local.
