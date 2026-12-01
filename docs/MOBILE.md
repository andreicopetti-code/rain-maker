# RainMaker Mobile — fluxo de trabalho oficial

Objetivo: uma experiência **mobile perfeita** em smartphone, com **100% das funcionalidades** da versão em [www.rainmaker.ia.br](https://www.rainmaker.ia.br), sem fork de produto e sem app nativo nesta fase.

## Decisões de arquitetura (fixadas)

| Decisão | Escolha | Motivo |
|---------|---------|--------|
| Forma do produto | **Web responsiva + adaptativa** no `apps/web` (Next.js) | Mesma auth, RLS, billing, IA e dados; um deploy |
| App nativo / Capacitor | **Fora do escopo agora** | Só após a web mobile estar sólida |
| PWA (install / offline leve) | **Fase final**, depois do shell e dos módulos críticos | Evita polir um shell errado |
| Desktop | **Preservar 100%** | Mobile é camada adaptativa, não reescrita |
| Breakpoint do shell | **`max-width: 899px`** = modo mobile; `≥900px` = desktop atual | Alinha com media queries já usadas (contatos, emails, home) |
| Navegação mobile | **Bottom tabs** (5 primárias) + menu “Mais” | Polegar; header atual não cabe em 7 itens |
| Drag no funil | Desktop mantém DnD; mobile usa **ações explícitas** (mover estágio) | Touch e DnD horizontal de colunas não convivem bem |
| Código | Componentes existentes + CSS/layout condicional; extrair só o que for compartilhado de verdade | Evita duplicar CRM |

### Bottom tabs (primárias)

1. Funil  
2. Agenda  
3. Contatos  
4. Empresas  
5. RM IA  

**Mais** (sheet): Dashboard, E-mails, Configurações, Billing, tema, conta.

---

## Princípios de qualidade (“perfeita”)

1. **Paridade funcional** — tudo que o desktop faz, o mobile faz (caminho diferente ok).
2. **Uma mão / polegar** — CTAs principais na zona inferior; sem hover obrigatório.
3. **Zero scroll horizontal acidental** no shell; scroll horizontal só onde for intencional (ex.: estágios do funil).
4. **Alvos ≥ 44px**; safe-area (notch / home indicator).
5. **Modais = sheets full-height** no mobile (`OpportunityModal`, agenda, compose de e-mail).
6. **Performance** — first paint útil &lt; ~2,5s em 4G médio; manter page-cache do `AppShell`.
7. **Desktop intocado em regressão** — cada PR mobile inclui checagem visual ≥900px nas rotas tocadas.
8. **Tokens** — reutilizar CSS variables de `globals.css`; não inventar tema paralelo.

---

## Inventário de superfícies

| Superfície | Arquivos âncora | Risco mobile | Estratégia |
|------------|-----------------|--------------|------------|
| Shell / nav | `AppShell`, `AppHeader`, `globals.css` | Alto | Header compacto + `MobileTabBar` |
| Funil | `KanbanBoard`, `KanbanColumn`, `OpportunityCard/Modal` | Crítico | Colunas com snap horizontal **ou** seletor de estágio + lista; mover via menu |
| Agenda | `CalendarView`, modais | Alto | Default **dia/lista** no mobile; mês secundário |
| Contatos | `ContactsAgenda`, `contatos.css` | Alto | Trocar tabela (`min-width: 996px`) por **lista de cards** |
| Empresas / CNPJ | `CnpjSearch` | Médio | Filtros empilhados; ficha em sheet |
| RM IA | `CeoChat` | Médio | Chat full-bleed; composer sticky |
| Dashboard | `DashboardView` | Médio | Grid 1 coluna; gráficos empilhados |
| E-mails | `EmailsView` | Alto | Master–detail em **duas rotas/estados** (lista → detalhe) |
| Config / Billing / Auth / Landing | pages + CSS | Baixo–médio | Empilhar formulários; landing já tem breakpoints |

---

## Fases de entrega

Cada fase = **1 branch / 1 PR** (ou stack curto), com critérios de aceite testáveis em viewport **390×844** e **430×932**, mais regressão desktop **1280×800**.

### Fase 0 — Fundações (este documento + contratos)

- [x] Decisões e fluxo documentados (`docs/MOBILE.md`)
- [ ] Constantes: breakpoint, lista de tabs, hook `useIsMobileShell()` (matchMedia + SSR-safe)
- [ ] Viewport meta / `viewport-fit=cover` se necessário
- [ ] Checklist de QA mobile em `docs/SMOKE_TEST.md` (seção Mobile)

**Aceite:** time alinhado; hook e tokens de layout existem sem mudar UI ainda (ou com feature flag CSS).

### Fase 1 — Shell mobile

- [ ] `MobileTabBar` fixa inferior com safe-area
- [ ] `AppHeader` mobile: logo + título da rota + ações contextuais (buscar / novo)
- [ ] Esconder nav horizontal desktop no breakpoint mobile
- [ ] Sheet “Mais” com rotas secundárias + UserMenu essentials
- [ ] `app-shell-content` com padding-bottom da tab bar
- [ ] Subscription banner não empurra tabs para fora da tela

**Aceite:** navegar Funil → Agenda → Contatos → Empresas → RM IA → Mais sem scroll no header; desktop idêntico.

### Fase 2 — Funil (core comercial)

- [ ] Layout mobile do board (estágio ativo + lista OU carrossel com snap)
- [ ] Card tocável; abrir `OpportunityModal` como sheet
- [ ] Mover estágio / perder / agendar sem drag
- [ ] Busca e “Nova oportunidade” acessíveis no header compacto
- [ ] Trash / filtros usáveis em tela estreita

**Aceite:** criar, editar, mover, perder, agendar e buscar oportunidade só com toque; paridade com desktop.

### Fase 3 — Contatos + Agenda

- [ ] Contatos: lista cards, busca, ações (ligar / WhatsApp / editar) com alvos grandes
- [ ] Agenda: vista dia/lista default; criar/editar evento em sheet
- [ ] Deep link oportunidade ↔ compromisso preservado

**Aceite:** fluxo diário do vendedor (ver contatos + compromissos do dia) sem zoom nem scroll horizontal.

### Fase 4 — Empresas + RM IA

- [ ] Busca CNPJ / filtros / ficha / “enviar ao funil” em fluxo vertical
- [ ] Chat RM IA full-screen; teclado não esconde composer (`visualViewport` se preciso)

**Aceite:** prospectar uma empresa e mandar ao funil; briefing/chat usável com teclado aberto.

### Fase 5 — Dashboard + E-mails

- [ ] Dashboard 1 coluna; metas e métricas legíveis
- [ ] E-mails: lista → detalhe → voltar; compose full-screen
- [ ] Badge de não lidos na tab/Mais

**Aceite:** ler/responder e-mail e consultar métricas sem layout quebrado.

### Fase 6 — Config, Billing, Auth polish + PWA

- [ ] Configurações e billing empilhados; UF / equipe / import sem overflow
- [ ] Login/register/forgot já ok — só polish de teclado e autofill
- [ ] `manifest.webmanifest` + ícones + “Add to Home Screen”
- [ ] Offline mínimo: shell + mensagem (sem prometer sync offline do CRM)

**Aceite:** instalar na home screen; configurar org e plano no telefone.

### Fase 7 — Hardening

- [ ] Passagem iOS Safari + Chrome Android
- [ ] Acessibilidade (foco, `aria`, contraste)
- [ ] Lighthouse mobile (performance / best practices) nas rotas logadas principais
- [ ] Remover hacks temporários; documentar padrões no README

---

## Ritual por PR (obrigatório)

1. Implementar **só a fase** (sem “já que estamos aqui”).
2. Testar viewport mobile **e** desktop nas rotas alteradas.
3. Anexar evidência (screenshot ou screen recording) no PR.
4. Smoke manual do checklist da fase.
5. Merge só com aceite da fase marcado.

## Ordem de prioridade de uso (vendedor em campo)

`Funil` → `Contatos` → `Agenda` → `Empresas` → `RM IA` → resto.

Isso define a ordem das fases 2–5.

## Fora de escopo (explícito)

- App Store / Play Store nativo
- Redesign visual da marca
- Novas features de CRM
- Offline-first com fila de mutações
- Trocar Kanban desktop por outra metáfora

## Próximo passo executável

Abrir branch da **Fase 1 — Shell mobile** e implementar `useIsMobileShell`, `MobileTabBar` e adaptação de `AppHeader` / `AppShell` sem regressão desktop.
