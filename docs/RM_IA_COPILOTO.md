# Piloto do copiloto comercial no RM IA

## Acesso

- Em desenvolvimento e no Vercel Preview, **RM IA → Hoje** aparece para quem tem RainMaker IA no plano. O link direto é `/ceo?view=hoje`.
- Defina `RM_COPILOT_ORG_IDS` no servidor com os IDs das organizações, separados por vírgula, para limitar o acesso aos participantes. Em produção, sem essa lista, o piloto permanece oculto.
- O chat continua disponível. Abrir a fila, registrar resultados e editar rascunhos não usa cota de IA nem depende do `proxy-ai`.

## Roteiro de teste

1. Em uma organização de teste, prepare quatro negócios ativos do mesmo vendedor. Inclua um **follow-up** vencido e pendente, uma **Proposta** sem previsão de fechamento, uma **Proposta** sem previsão mas com agendamento futuro e outro negócio em **Negociação** sem data. Crie também um Ganho ou Perdido e um negócio de outro vendedor.
2. Entre como vendedor e abra **Hoje**. Confira que a fila contém no máximo três ações da própria carteira, com motivo, evidência, responsável e prazo. Em uma proposta com compromisso futuro, a recomendação deve aproveitar o compromisso.
3. Use **Preparar mensagem** para revisar o rascunho e **Abrir negócio** para conferir a evidência. Abrir o canal não envia a mensagem. Confirme que é possível voltar ao chat.
4. No primeiro negócio, registre **Próximo passo aceito** com uma ação concreta e data. Tente salvar sem data antes de confirmar: o resultado não deve ser registrado. Recarregue e confira que o registro persiste e o negócio sai da fila. A ação não altera etapa nem cria evento na agenda.
5. Registre **Sem próximo passo aceito** em outro negócio e **Sugestão não se aplica** com motivo em um terceiro. A fila não deve oferecer uma quarta prioridade naquele dia. Se as pendências continuarem amanhã, podem voltar à fila; um próximo passo aceito suprime a sugestão até o fim da data combinada.
6. Entre como gestor (admin) na mesma organização. Em **Visão do gestor**, confira **1 de 2 negócios trabalhados** com próximo passo aceito e **1 sugestão não aplicável**, se estes forem os únicos registros dos últimos sete dias. Confira os sinais pendentes por responsável. O gestor não registra resultados pela carteira de outro vendedor.
7. Em outra organização, confira que os negócios e resultados do piloto original não são exibidos. Um usuário `viewer` não pode registrar resultados.

A visão do gestor mede resultados **declarados** pelos vendedores, para negócios da carteira atual e sem duplicar o mesmo negócio na janela. Negócios sem resultado registrado e sugestões não aplicáveis ficam fora do denominador. A métrica não é conversão em vendas. Revise também os casos em que os alertas não se aplicam para calibrar os sinais.

## Testes locais

```sh
npx --yes tsx --tsconfig apps/web/tsconfig.json --test apps/web/src/lib/ceo/__tests__/*.test.ts
npx tsc --noEmit -p apps/web/tsconfig.json
npm run build -w @ceo-brain/web
```
