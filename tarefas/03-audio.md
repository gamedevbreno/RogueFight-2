# Tarefa 03 — Áudio sintetizado (GPT)

Contexto: roguelike 2.5D no navegador, sem arquivos de áudio externos.

Implemente somente `src/audio/sfx.ts`:
- `playSfx(name)` com WebAudio: oscilador + envelope, sons curtos e distintos para
  `hit`, `dash`, `shoot`, `explosion`, `hurt`, `death`, `upgrade`, `coin`, `boss`
- Volume master e mudo persistidos; contexto de áudio só inicia após gesto do usuário
- Limite de vozes simultâneas (máx. 16) para não estourar em onda grande

Critérios de aceite:
- Dado 50 chamadas de `hit` no mesmo frame, então no máximo 16 vozes soam
- Dado mudo ligado, então nenhum som e nenhuma exceção
- Cada som dura menos de 0,5s e não clipa (ganho total controlado)

Fora de escopo: música de fundo (tarefa futura, se houver).
