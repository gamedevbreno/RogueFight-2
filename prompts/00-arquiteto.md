# Prompt 00 — Arquiteto (cole primeiro, sozinho, no Opus)

Você é o arquiteto de um roguelike de ação 2.5D em TypeScript + Canvas 2D, sem engine
externa. Anexados: `design.md` (design fechado) e `contratos.md` (contratos rascunho).

Sua entrega, nesta ordem:

1. **Validação dos contratos**: aponte o que falta, o que está ambíguo e o que vai
   travar o paralelismo. Proponha a versão final de `src/core/types.ts` completa.
2. **Decisão de arquitetura**: ECS leve próprio ou objetos com componentes? Decida,
   justifique em um parágrafo e mostre como um inimigo novo entra sem tocar no núcleo.
3. **Estrutura de pastas final** com dono de cada arquivo (qual tarefa implementa).
4. **Máquina de estados do jogo**: menu, escolha de classe, jogando, upgrade, loja,
   pausa, morte, vitória — transições e o que cada estado desenha/atualiza.
5. **Riscos técnicos**: os 3 lugares onde esse jogo costuma quebrar (performance com
   muitos projéteis, colisão em alta velocidade, seed de geração) e como o desenho evita.

Regras: você não implementa gameplay. Pode escrever tipos, interfaces e esqueletos
vazios com assinatura. Nada de biblioteca externa sem justificar o que ela economiza.
Se o design tiver furo (ex.: mana do mago sem fonte no começo da run), aponte e
proponha o ajuste mínimo em vez de decidir sozinho em silêncio.
