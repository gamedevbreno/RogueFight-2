# Tarefa 10 — Personagens anime no Blender via MCP (Opus + você aprovando render)

Contexto: roguelike 2.5D no Canvas; personagens jogáveis estilo anime viram
spritesheet renderizado do Blender. Leia `docs/arte-anime.md` e `design.md`.

Pré-requisito humano: Blender 5.1+ com o MCP oficial do Blender Lab conectado no
Claude, trabalhando em cópia do arquivo do projeto.

Sua entrega, em iterações curtas com render de aprovação a cada etapa:

1. **Espadachim**: modelo chibi estilizado (cabelo espetado, roupa de combate, katana),
   paleta fechada, rig simples (tronco, cabeça, braços, pernas, arma).
2. **Mago**: mesmo esqueleto reaproveitado, visual distinto (chapéu/capuz, cajado, manto).
3. **Animações por personagem**: idle, andar 4 direções, ataque, dash, habilidade,
   dano, morte — 6–8 frames por ciclo, poses legíveis em 64px.
4. **Exportação**: câmera ortográfica fixa, fundo transparente, atlas PNG + JSON de
   frames no formato que a tarefa de render espera (confirme o formato antes de exportar).

Regras:
- Mostre render e espere aprovação antes de avançar de etapa; não modele os dois
  personagens inteiros sem checkpoint.
- Proporção e silhueta mandam: se não lê em 64px, simplifique.
- Salve versões do .blend por etapa (v1-modelo, v2-rig, v3-animacao) para poder voltar.
- Nada de asset externo com licença duvidosa; base gerada por IA precisa ser declarada.


## Ajustes do Arquiteto (prevalecem sobre o texto acima)

- Formato de exportação fechado: tipo `SpriteAtlas` em `src/core/types.ts`. Saída em `public/sprites/`.
