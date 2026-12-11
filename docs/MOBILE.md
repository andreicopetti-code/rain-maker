# RainMaker Mobile — fluxo oficial

Objetivo: experiência smartphone com paridade funcional de [www.rainmaker.ia.br](https://www.rainmaker.ia.br), no mesmo `apps/web`.

## Decisões

| Item | Valor |
|------|--------|
| Forma | Web responsiva/adaptativa (sem app nativo nesta fase) |
| Breakpoint do shell | `max-width: 899px` |
| Nav mobile | Bottom tabs: Funil, Agenda, Contatos, Empresas, RM IA + sheet Mais |
| Desktop | Preservado ≥900px |
| PWA | `manifest.webmanifest` + ícones 192/512/1024 + maskable + apple splashes nativos |
| Ícones PWA | Master ≥1024px → `python3 apps/web/scripts/generate-pwa-icons.py <master>` |

## Fases

| Fase | Status | Entrega |
|------|--------|---------|
| 0 Fundações | Feito | Este doc |
| 1 Shell | Feito | Bottom tabs + header compacto + Mais |
| 2 Funil | Feito | Uma etapa por tela + swipe (sem rail) + FAB; CSS evita flash desktop |
| 3 Contatos + Agenda | Feito | Cards + vista Lista |
| 4 Empresas + RM IA | Feito | Layouts empilhados |
| 5 Dashboard + E-mails | Feito | 1 coluna + lista→detalhe |
| 6 Config + PWA | Feito | Settings/billing mobile + installável |
| 7 Hardening | Feito | Inputs 16px iOS, billing no shell, safe-area |
| Nav perf | Feito | Cache do roteador reutiliza telas visitadas; lock de scroll com contador |
| Funil→aba | Feito | Sai da etapa atual sem flash em Leads; voltar ao Funil recomeça em Leads |
| Tab bar estável | Feito | Tab bar `position:fixed` + altura via visualViewport; sem gap branco intermitente |
| CNPJ actions | Feito | Botões do card empilham/encaixam na largura mobile |
| Shell hydrate | Feito | `useIsMobileShell` SSR via UA/CH — sem flip desktop→touch no Funil/Agenda |
| Teclado | Feito | Tab bar some com teclado; scroll-into-view do campo; `interactive-widget=resizes-content` |
| Troca de aba | Feito | Roteador Next mantém URL, conteúdo e histórico em sincronia. Prefetch completo para o Funil; carregamento e tentativa novamente nas demais idas que precisam de dados. |
| Instalar app | Feito | Banner BIP Android + guia iOS A2HS; atalho em Mais |
| SW mínimo | Feito | Assets/`offline.html`; navegações só rede (sem HTML auth em cache) |
| Smoke e2e | Feito | Playwright 390×844 (tabs, swipe, modal, CNPJ, tab bar) + GH Actions |

## Smoke automatizado (Playwright)

```bash
# 1x: browsers
npx playwright install chromium

# Público (login) sempre; autenticado exige credenciais de teste
E2E_EMAIL='user@example.com' \
E2E_PASSWORD='…' \
E2E_BASE_URL='https://www.rainmaker.ia.br' \
npm run test:mobile-smoke
```

Opcional: `E2E_CNPJ` (só dígitos) para a asserção de ações do card. Sem `E2E_EMAIL`/`E2E_PASSWORD`, só o caso público roda.

CI: `.github/workflows/mobile-smoke.yml` (secrets `E2E_EMAIL`, `E2E_PASSWORD`, opcionais `E2E_BASE_URL` / `E2E_CNPJ`).

## Smoke rápido (mobile)

1. Tabs: Funil → Agenda → Contatos → Empresas → RM IA → Mais  
2. Funil: deslizar entre estágios, Mover discreto, FAB +, modal sheet; sem flash desktop  
3. Contatos em cards; Agenda em Lista  
4. E-mails: abrir e voltar  
5. Billing pelo Mais mantém tab bar  
6. Desktop 1280×800 inalterado  
7. (Opcional) Add to Home Screen via manifest  
8. Offline: airplane mode → mensagem “Você está offline” (não tela branca)  
9. Smoke e2e: `npm run test:mobile-smoke` (ver seção Playwright acima) 

## Ritual de PR

Viewports 390×844 e 430×932 + regressão desktop 1280×800.
