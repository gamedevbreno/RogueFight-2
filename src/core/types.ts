// CONTRATO. Só o Arquiteto altera este arquivo. Apenas tipos: nenhum código em runtime.
// Unidades: posição em px de mundo, tempo em segundos, velocidade em px/s, ângulo em radianos.
// O mundo é um plano visto de cima, sem achatar Y. O 2.5D existe só no render.

// ───────────── Base ─────────────
export interface Vec2 { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number } // x,y = canto superior esquerdo

export type Team = "player" | "enemy" | "neutral";
export type ClassId = "swordsman" | "mage" | "archer" | "fighter";
/** String aberta de propósito: inimigo novo não exige editar este arquivo. */
export type EnemyKind = string;

export type AnimName = "idle" | "walk" | "attack" | "dash" | "ability" | "hurt" | "death";
export interface AnimState { name: AnimName; time: number } // time = segundos desde o início

export interface Entity {
  id: number;              // único na run, nunca reutilizado
  pos: Vec2;
  prevPos: Vec2;           // posição no tick anterior: interpolação e colisão varrida
  vel: Vec2;               // movimento voluntário (input ou IA)
  impulse: Vec2;           // knockback; decai sozinho e a IA não o sobrescreve
  radius: number;
  hp: number;              // só combat/ diminui; cura só por game/
  maxHp: number;
  team: Team;
  alive: boolean;
  invuln: number;          // segundos restantes de invulnerabilidade
  facing: Vec2;            // unitário
  anim: AnimState;
}

export interface Rng {
  next(): number;                         // [0, 1)
  int(min: number, max: number): number;  // inclusivo nos dois lados
  pick<T>(items: readonly T[]): T;        // items não pode ser vazio
}

// ───────────── Input e câmera ─────────────
export interface Camera { pos: Vec2; zoom: number; viewport: Vec2 } // pos = centro, no mundo

/** Controle. Só `game/` interpreta; classes continuam lendo move, aim, attack, dash e ability. */
export interface PadInput {
  aim: Vec2 | null;        // segurado; analógico direito, comprimento de 0 a 1; null = solto
  nav: "up" | "down" | "left" | "right" | null; // borda (menus)
  confirm: boolean;        // borda; A (menus)
  back: boolean;           // borda; B (menus)
  lost: boolean;           // borda; o controle em uso foi desconectado
}

export type TouchButton = "attack" | "dash" | "ability" | "pause";

/** Tela de toque. Só `game/` interpreta. Coordenadas na tela lógica; podem passar da borda. */
export interface TouchInput {
  aim: Vec2 | null;        // arrasto do botão segurado ou solto agora, comprimento de 0 a 1; null = mira automática
  held: "attack" | "ability" | null;            // botão que decide a mira
  stick: { base: Vec2; knob: Vec2 } | null;     // direcional em uso; só para desenhar
}

/** "segurado" = estado contínuo. "borda" = true em um único tick por aperto. */
export interface InputState {
  move: Vec2;              // segurado; comprimento de 0 a 1
  aim: Vec2;               // mouse no mundo
  pointer: Vec2;           // mouse na tela lógica (menus)
  attack: boolean;         // segurado
  dash: boolean;           // borda
  ability: boolean;        // borda
  pause: boolean;          // borda
  click: boolean;          // borda (menus)
  choice: 0 | 1 | 2 | 3;   // borda; teclas 1, 2, 3; 0 = nenhuma
  pad?: PadInput;          // ausente = o último dispositivo usado não foi o controle
  touch?: TouchInput;      // ausente = o último dispositivo usado não foi a tela de toque
}

// ───────────── Arena ─────────────
export type FloorKind = "normal" | "miniboss" | "boss";

/** Imutável depois de gerada. O que muda durante o andar fica em World. */
export interface Arena {
  readonly seed: number;
  readonly floor: number;
  readonly kind: FloorKind;
  readonly width: number;
  readonly height: number;
  readonly obstacles: readonly Rect[];    // as bordas da arena são paredes implícitas
  readonly playerSpawn: Readonly<Vec2>;
  readonly enemySpawns: readonly Readonly<Vec2>[];
}

export interface MoveResult {
  pos: Vec2;
  hit: boolean;
  normal: Vec2;            // normal da primeira parede tocada; (0,0) se hit = false
}

// ───────────── Combate ─────────────
export type DamageKind = "melee" | "ground" | "projectile" | "explosion" | "dash" | "contact";

export interface DamageEvent {
  sourceId: number;
  sourceKind: EnemyKind | ClassId; // sobrevive à morte da fonte; usado na tela de morte
  targetId: number;
  amount: number;
  knockback?: Vec2;
  kind: DamageKind;
  tag: string;             // qual ataque foi; ex.: "mage.basic", "tank.slam"
  crit?: boolean;          // golpe crítico do jogador; `amount` já vem dobrado
}

/** A mesma forma serve para o aviso e para o dano: o que se vê é o que acerta. */
export type AreaShape =
  | { type: "circle"; center: Vec2; radius: number }
  | { type: "cone"; origin: Vec2; dir: Vec2; arc: number; range: number } // arc = abertura total
  | { type: "line"; from: Vec2; to: Vec2; width: number };

export interface AttackBase {
  sourceId: number;
  sourceKind: EnemyKind | ClassId;
  team: Team;              // acerta entidades vivas de outro time, exceto "neutral"
  amount: number;
  knockback: number;       // px/s, na direção fonte -> alvo; 0 = nenhum
  kind: DamageKind;
  tag: string;
}

/** Golpe, explosão, investida e dash. Cada alvo é atingido no máximo uma vez por área. */
export interface AreaAttack extends AttackBase {
  shape: AreaShape;
  telegraphShape?: AreaShape;     // se o aviso for diferente (ex.: linha da investida)
  delay: number;                  // aviso; time "enemy" exige >= TELEGRAPH_MIN
  active: number;                 // duração do dano após o aviso; 0 = um tick
  followSource: boolean;          // a forma acompanha a fonte
  cancelOnSourceDeath: boolean;
  launch?: Launch;                // só para desenhar; o dano não depende disto
}

/** Bomba que voa em arco até o centro da área e cai quando `delay` acaba. */
export interface Launch {
  from: Vec2;              // no chão, sob a boca de quem lança
  height: number;          // da boca, em px
  at: number;              // segundos do aviso até ela sair
}

export interface AreaZone extends AreaAttack {
  elapsed: number;         // aviso enquanto elapsed < delay
  hitIds: number[];
}

export interface ProjectileSpec extends AttackBase {
  pos: Vec2;
  vel: Vec2;
  radius: number;
  life: number;
  bounces: number;         // ricochetes restantes em parede
  pierce: number;          // alvos extras que atravessa
}

export interface Projectile extends ProjectileSpec {
  prevPos: Vec2;
  alive: boolean;          // false = slot livre do pool
  hitIds: number[];
}

/** Preparação sem área própria (ex.: atirador mirando). Áreas avisam por World.zones. */
export interface Telegraph { shape: AreaShape; elapsed: number; duration: number }

// ───────────── Comandos e eventos ─────────────
export type SfxName =
  | "hit" | "dash" | "shoot" | "explosion" | "hurt" | "death" | "upgrade" | "coin" | "boss"
  | "slash" | "spin" | "bow" | "punch";

/** Classes e IA só pedem; combat/ e game/ executam no mesmo tick. */
export type SimCommand =
  | { type: "area"; attack: AreaAttack }
  | { type: "projectile"; spec: ProjectileSpec }
  | { type: "spawnEnemy"; kind: EnemyKind; pos: Vec2; summonerId: number | null }
  | { type: "kill"; targetId: number }     // autodestruição; não rende essência
  | { type: "sfx"; name: SfxName };

/** Fatos do tick anterior, legíveis por todos durante o tick atual. */
export type SimEvent =
  | { type: "hit"; damage: DamageEvent; pos: Vec2; killed: boolean }
  | { type: "blocked"; targetId: number; pos: Vec2 }   // dano ignorado por invulnerabilidade
  | { type: "death"; id: number; team: Team; kind: EnemyKind | ClassId; pos: Vec2; selfKill: boolean }
  | { type: "ward"; pos: Vec2 }                        // a segunda chance salvou o jogador
  | { type: "bounce"; pos: Vec2 };

// ───────────── Jogador ─────────────
/** Tudo que upgrade pode alterar. Classe lê daqui; nunca de constante já modificada. */
export interface PlayerStats {
  maxHp: number;
  moveSpeed: number;
  damageMul: number;
  attackSpeedMul: number;
  areaMul: number;
  knockbackMul: number;
  dashCharges: number;
  dashCooldown: number;
  dashDamage: number;
  abilityCooldownMul: number;
  extraProjectiles: number;
  projectileBounces: number;
  projectilePierce: number;
  maxMana: number;         // 0 = classe sem mana
  manaPerHit: number;
  essenceMul: number;
  critChance: number;      // 0 a 1; crítico causa o dobro
  executeMul: number;      // dano extra em inimigo com pouca vida; 0 = nenhum
  damageTakenMul: number;
  killHeal: number;        // vida por abate; invocado não conta
  killBlast: number;       // dano da explosão; 0 = não tem. O mesmo vale para as de baixo
  dashBlast: number;
  hurtBlast: number;
  blastEcho: number;       // fração do dano na repetição da explosão da Maga e do Punho Meteoro
  slashWave: number;       // dano da onda do terceiro corte do Espadachim
  wards: number;           // golpes fatais que a run perdoa
  aimedMul: number;        // Arqueiro: dano da primeira flecha depois do dash
  rainPulses: number;      // Arqueiro: ondas da chuva de flechas
  rechargePerHit: number;  // Lutadora: segundos a menos na recarga da habilidade por soco que acerta
  punchEcho: number;       // Lutadora: fração do dano no soco repetido; 0 = não repete
}

export interface Player extends Entity {
  team: "player";
  classId: ClassId;
  stats: PlayerStats;
  mana: number;
  wards: number;           // segundas chances que restam na run
  attackCooldown: number;
  abilityCooldown: number;
  comboStep: number;       // próximo golpe: 0, 1 ou 2; no Arqueiro, 1 = tiro forte pronto
  comboTimer: number;      // zera o combo ao expirar
  dash: { charges: number; recharge: number; time: number; dir: Vec2 }; // time > 0 = em dash
}

export interface PlayerClassDef {
  readonly id: ClassId;
  readonly name: string;
  readonly description: string;
  readonly radius: number;
  readonly baseStats: Readonly<PlayerStats>;
  update(player: Player, input: InputState, world: World, dt: number): void;
}

// ───────────── Inimigos ─────────────
export interface EnemyVisual { shape: "circle" | "square" | "triangle" | "diamond" | "hexagon"; color: string; scale: number }

export interface Enemy extends Entity {
  team: "enemy";
  kind: EnemyKind;
  rank: FloorKind;         // "normal" = comum; os outros ganham barra de vida
  damageMul: number;       // escala do andar
  summonerId: number | null;
  telegraph: Telegraph | null;
  visual: Readonly<EnemyVisual>;
  /** Memória privada do comportamento; ninguém de fora interpreta. */
  ai: { state: string; time: number; mem: Record<string, number> };
}

export interface EnemyDef {
  readonly kind: EnemyKind;
  readonly name: string;           // aparece na tela de morte
  readonly rank: FloorKind;
  readonly firstFloor: number;
  readonly spawnCost: number;      // orçamento de onda; 0 = só por invocação ou andar especial
  readonly radius: number;
  readonly baseHp: number;
  readonly essence: number;
  readonly visual: Readonly<EnemyVisual>;
  update(enemy: Enemy, world: World, dt: number): void;
}

// ───────────── Mundo ─────────────
/** Inimigos do andar que ainda não entraram. A primeira leva pode estar parcialmente liberada. */
export interface WaveQueue { waves: EnemyKind[][]; releasing: boolean; spawned: number }

export interface World {
  tick: number;
  time: number;            // segundos no andar
  nextId: number;
  difficulty: number;      // da run; vale também para os invocados
  rng: Rng;                // única fonte de acaso da simulação
  arena: Arena;
  clearedAt: number | null; // `time` em que o andar ficou limpo; a melhoria abre em seguida
  portal: Vec2 | null;     // só nos andares de chefão: abre onde ele caiu
  waves: WaveQueue;        // só game/ lê e altera
  player: Player;
  enemies: Enemy[];
  projectiles: Projectile[]; // pool de tamanho fixo: sempre checar alive
  zones: AreaZone[];
  commands: SimCommand[];
  events: SimEvent[];
}

// ───────────── Progressão ─────────────
export type Rarity = "common" | "rare" | "epic";

export interface UpgradeDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly rarity: Rarity;
  readonly maxStacks: number;
  readonly classes?: readonly ClassId[];  // ausente = todas
  readonly requiresUnlock?: string;       // id de MetaUnlockDef
  /** Pura: devolve um novo objeto. */
  apply(stats: Readonly<PlayerStats>, stacks: number): PlayerStats;
}

export interface MetaUnlockDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly cost: number;
  readonly maxLevel: number;
  readonly effect:
    | { type: "class"; classId: ClassId }
    | { type: "pool" }
    | { type: "maxHp"; perLevel: number }
    | { type: "dashCharge"; perLevel: number }
    | { type: "essence"; perLevel: number }   // essência no começo da run
    | { type: "reroll"; perLevel: number }    // trocas de cartas por escolha
    | { type: "startCard" }                   // escolha de melhoria antes do andar 1
    | { type: "ward"; perLevel: number };
}

export type ShopItem =
  | { type: "upgrade"; upgrade: UpgradeDef; cost: number; sold: boolean }
  | { type: "heal"; fraction: number; cost: number; sold: boolean }; // fração do maxHp

export interface SaveData {
  version: 1;
  fragments: number;
  unlocks: Record<string, number>;        // id -> nível
  bestFloor: number;
  runsPlayed: number;
  totalTime: number;
  difficulty: number;                     // escolhida para a próxima run
  maxDifficulty: number;                  // a mais alta liberada; 0 = só a normal
}

export interface LoadResult { data: SaveData; warning: string | null }

// ───────────── Jogo ─────────────
export interface RunState {
  seed: number;
  classId: ClassId;
  floor: number;           // começa em 1
  endless: boolean;
  difficulty: number;      // 0 = normal
  time: number;            // só conta em "playing"
  essence: number;
  fragmentsEarned: number;
  kills: number;
  upgrades: Record<string, number>;       // id -> pilhas
  lastHit: DamageEvent | null;
}

export interface RunSummary {
  floor: number;
  time: number;
  kills: number;
  fragmentsEarned: number;
  killedBy: { name: string; kind: DamageKind } | null; // null = vitória ou desistência
  affordable: readonly MetaUnlockDef[];   // o que já dá para desbloquear
  newDifficulty: number | null;           // liberada por esta vitória
}

export type Screen =
  | { id: "menu" }
  | { id: "unlocks" }
  | { id: "classSelect" }
  | { id: "playing" }
  | { id: "upgrade"; offers: readonly UpgradeDef[]; rerolls: number; start: boolean } // start = antes do andar 1
  | { id: "shop"; items: ShopItem[] }
  | { id: "pause" }
  | { id: "death"; summary: RunSummary }
  | { id: "victory"; summary: RunSummary };

/** focus = índice em layoutButtons; aim = mira em relação ao jogador, em px de mundo. */
export interface PadUi { focus: number; aim: Vec2 }

/** aim = alvo em relação ao jogador, em px de mundo; null = nenhum botão de mira segurado. */
export interface TouchUi { aim: Vec2 | null; held: TouchInput["held"]; stick: TouchInput["stick"] }

export interface GameState {
  screen: Screen;
  save: SaveData;
  saveWarning: string | null;
  run: RunState | null;    // null em menu, unlocks e classSelect
  world: World | null;     // idem
  camera: Camera;
  pad: PadUi | null;       // null = outro dispositivo; só game/ altera
  touch: TouchUi | null;   // idem
}

// ───────────── Interface ─────────────
export type UiAction =
  | { type: "openClassSelect" }
  | { type: "openUnlocks" }
  | { type: "setDifficulty"; level: number }
  | { type: "startRun"; classId: ClassId }
  | { type: "buyUnlock"; id: string }
  | { type: "pickUpgrade"; index: number }
  | { type: "rerollOffers" }
  | { type: "buyItem"; index: number }
  | { type: "leaveShop" }
  | { type: "resume" }
  | { type: "abandonRun" }
  | { type: "continueEndless" }
  | { type: "toMenu" }
  | { type: "toggleMute" }
  | { type: "toggleMusic" };

export interface UiButton { rect: Rect; label: string; action: UiAction; enabled: boolean }

// ───────────── Sprites (tarefas 08 e 10) ─────────────
export type SpriteDir = "down" | "downRight" | "right" | "upRight" | "up" | "upLeft" | "left" | "downLeft";
/** JSON que acompanha o PNG. A troca de personagem é troca de atlas. */
export interface SpriteAtlas {
  image: string;
  pivot: Vec2;             // ponto dos pés, em px dentro do quadro; coincide com Entity.pos
  anims: Record<AnimName, { fps: number; loop: boolean; frames: Record<SpriteDir, Rect[]> }>;
}
