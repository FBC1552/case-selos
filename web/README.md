# Site do case (réplica do dashboard da V3)

Réplica em HTML do relatório `powerbi/CaseSelosV3.pbip`, sem o nome da empresa. Os dados e os textos vêm do próprio relatório e da base.

```
python tools/exportar.py      # V3 -> public/dados (base, manifesto, dicionário) e conhecimento/ (trechos do chatbot)
python tools/paridade_esperado.py && npm test   # números do site x pandas x README
npm run dev                   # http://localhost:5181
```

- `src/calculos/`: contas usadas pela tela e (etapa 4) pelo chatbot.
- `src/paginas.tsx`: um bloco por visual do manifesto; posições = Power BI (1280x720).
- `src/excel.ts`: exportação .xlsx no navegador (botão do menu; o chatbot vai usar a mesma função).
- O exportador só lê a V3: não roda o `4_gerar_powerbi.py`.

## Senha e chatbot (Cloudflare Pages Functions)

- `functions/_middleware.ts`: senha na frente de tudo (dados e chatbot inclusive). Local: `.dev.vars` (SENHA=teste-local, DEV=1).
- `servidor/chat.ts`: roteador (IA escolhe ferramentas) -> `servidor/ferramentas.ts` (contas com `src/calculos`) + `servidor/conhecimento.ts` (busca no material) -> resposta -> travas (`servidor/trava.ts`: sem nome da empresa; número fora dos dados vira alerta).
- Excel pelo chatbot: a IA só devolve os filtros; a planilha é montada no navegador por `src/excel.ts`.
- Limite: 40 perguntas por dia (tabela `uso_chat` no D1) e 8 por minuto. A cota de IA é a mesma do Advogato (~70 neurons por pergunta).
- Reindexar o material depois de `tools/exportar.py`: `npm run build`, `npx wrangler pages dev --port 8788`, entrar no site e rodar `node tools/indexar.mjs http://127.0.0.1:8788 "case_sessao=..."`.
- Ao reiniciar o `wrangler pages dev`, mate os processos antigos: um servidor preso na porta 8788 faz tudo travar sem erro.
