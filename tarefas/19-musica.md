# Tarefa 19 — Música

O jogo só tinha efeitos curtos. Entra música original, sintetizada com WebAudio, sem arquivos externos.

- Trilhas em laço: menu (também na escolha de classe), andar normal e mini-boss/boss
- Trocar de tela ou de andar cruza uma trilha com a outra; a mesma trilha segue sem recomeçar
- Pausa, melhoria e loja tocam mais baixo; melhoria e loja usam sempre a trilha do andar normal
- Andar limpo acalma na hora: a trilha de chefe não continua enquanto o jogador ainda anda pela arena
- Derrota e vitória têm um encerramento curto, seguido de silêncio
- Botão de música no menu e na pausa, separado do mudo geral e gravado junto dele em `AUDIO_KEY`

Critérios de aceite:
- Todas as vozes da música somadas no pior caso não passam do pico de um golpe (`hit`)
- Nada toca antes do primeiro gesto do usuário
- Toda voz já nasce com hora para parar; trilha trocada, mudo ou música desligada não deixam nós ligados
- Preferências gravadas antes desta tarefa continuam valendo, com a música ligada
- Nada de áudio altera `GameState`

Fora de escopo: controle deslizante de volume e trilha própria para cada chefe.
