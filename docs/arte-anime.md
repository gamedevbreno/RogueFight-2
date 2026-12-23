# Arte anime — pipeline Blender → spritesheet

## Decisão

Personagens jogáveis estilo anime modelados no **Blender via MCP**, renderizados como
**spritesheet 2D** para o Canvas. O jogo não vira 3D: o Blender é a fábrica de sprites.

Por que assim:
- Anime de verdade em 3D tempo real no navegador (toon shader, contorno, cabelo)
  é projeto próprio e pesado; sprite renderizado entrega o visual sem custo de runtime.
- Um modelo rende todas as direções e animações com consistência — gerar sprite 2D
  solto por IA quebra consistência entre frames.
- Você já modela no Blender (projeto Roblox); o MCP deixa o agente iterar no modelo
  enquanto você aprova por render.

## MCP, computer use ou outra ferramenta?

| Opção | Veredito |
|---|---|
| **Blender MCP (oficial, Blender Lab)** | **Recomendado.** Blender 5.1+, conecta no Claude Desktop/Code; o agente executa Python dentro do Blender, cria objetos, materiais, câmera e render. Iteração rápida e repetível. |
| Blender MCP (comunidade) | Alternativa se seu Blender for < 5.1; ainda traz geração de modelo por IA (Hyper3D Rodin) com créditos pagos. |
| Computer use (clicar na interface) | Não. Lento, frágil, queima token com screenshot e erra coordenada. Só para o que MCP não alcança. |
| Gerador 3D por IA (Rodin/Tripo/Meshy) | Útil como **base** do corpo/cabelo anime, depois limpa e rigga no Blender. Não entrega animação pronta nem estilo consistente sozinho. |
| Sprite 2D por imagem (IA) | Rápido para concept e retrato de menu; ruim para spritesheet consistente. Use para definir o visual, não como asset final. |

Aviso do MCP oficial: ele executa código gerado pela IA sem sandbox. Trabalhe em
arquivo cópia do projeto, nunca no `.blend` único sem backup.

## Pipeline

1. **Concept**: gerar 2–3 imagens de referência por personagem (frente, costas, perfil)
   com o visual anime fechado: cabelo, roupa, arma, paleta.
2. **Modelo base**: corpo chibi/low-poly estilizado no Blender via MCP (proporção
   cabeça grande lê melhor em sprite pequeno), ou base de gerador 3D limpa no Blender.
3. **Rig simples**: ossos para tronco, cabeça, braços, pernas, arma. Sem facial.
4. **Animações**: idle, andar (4 direções), ataque, dash, habilidade, dano, morte.
   Poucos frames por ciclo (6–8) com pose forte > muitos frames mornos.
5. **Render spritesheet**: câmera ortográfica fixa, fundo transparente, iluminação
   chapada/toon, contorno. Exporta PNG por frame + atlas com JSON de frames.
6. **Integração**: tarefa de render do jogo consome o atlas; troca de personagem é
   troca de atlas, sem mudar código.

## Escopo realista

- Jogáveis anime completos: espadachim e mago.
- Inimigos: silhuetas estilizadas simples (podem ser modelo único recolorido/escalado
  por tipo no começo); mini-boss e boss com modelo próprio depois que o loop estiver divertido.
- Se o modelo travar o cronograma, o jogo roda com placeholder geométrico e o sprite
  entra quando estiver pronto — gameplay não espera arte.
