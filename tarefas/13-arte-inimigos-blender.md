# Tarefa 13 — Inimigos e chefões no Blender (Astra, que fez os jogáveis)

Contexto: Espadachim e Maga já têm modelo e atlas; os inimigos ainda são formas geométricas.
Leia `docs/arte-anime.md`, `docs/design.md` (tabela de inimigos) e a tarefa 10, cujo processo se
repete aqui. Pré-requisito: Blender aberto com o MCP conectado.

Entregue somente `art/blender/<inimigo>/`, `public/sprites/<kind>.png` e `.json`, e o
carregamento em `src/main.ts` (`loadSprite` já aceita tipo de inimigo).

Ordem, com render de aprovação humana em cada lote:
1. **Lote A**: `chaser`, `shooter`, `bomber`, `tank`. Cobre os andares 1 a 4
2. **Lote B**: `chaserElite`, `shooterElite` (variações do A, recoloridas e com acessório) e `summoner`
3. **Lote C**: `miniboss` e `boss`, com modelo próprio

Regras:
- Formato `SpriteAtlas` de `src/core/types.ts`, o mesmo dos personagens. O atlas precisa das sete
  animações; quando o jogo não usa uma (`hurt`, `death`, `dash`), repita um quadro de `idle`
- `pivot` nos pés. A largura do corpo acompanha `radius` da definição em `src/entities/enemies/`:
  colisão e desenho precisam bater
- Animações `attack` e `ability` começam junto com o aviso de no mínimo 0,4 s: a pose de preparação vem
  primeiro, e o golpe sai no fim do aviso
- Silhueta distinta por tipo a 64 px, mesmo em cinza. Mantenha a cor de `visual.color` como dominante
- Elites e chefões precisam se destacar sem a coroa desenhada pelo código, que some com o atlas
- Contraste com o piso azul-escuro (`#162639`): nada de roupa azul-marinho
- Declare qualquer base gerada por IA. Nada de asset com licença duvidosa

Critérios de aceite:
- Cada tipo reconhecível em uma captura com dez inimigos misturados
- Sem atlas carregado, o desenho geométrico continua funcionando
- Tamanho total dos PNGs de inimigos até 8 MB

Fora de escopo: comportamento, dano, vida e raio dos inimigos.
