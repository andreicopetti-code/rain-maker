'use client';

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { MobileRouteSkeleton } from '@/components/mobile/MobileRouteSkeleton';
import { navKeyFromPath, type MainNavHref } from '@/lib/nav/main-nav';

type PageCacheContextValue = {
  /** Mostra imediatamente a versão em cache da rota (se existir). */
  showCached: (href: string) => boolean;
  hasCached: (href: string) => boolean;
  /** Nav em curso servida do cache — esconde a barra azul de pending. */
  instantFromCache: boolean;
  /** Rota “ativa” visual (inclui overlay otimista). */
  activeNavKey: MainNavHref | null;
  /** Registra o children RSC da rota atual no keep-alive. */
  registerPage: (key: MainNavHref | null, node: ReactNode) => void;
  optimisticKey: MainNavHref | null;
  pageKey: MainNavHref | null;
  getCached: (key: MainNavHref) => ReactNode | undefined;
};

const PageCacheContext = createContext<PageCacheContextValue | null>(null);

/** Quantas rotas manter no Map (LRU). Só 1 pane fica montado no DOM. */
const CACHE_LIMIT = 4;

export function usePageCache() {
  const ctx = useContext(PageCacheContext);
  if (!ctx) {
    return {
      showCached: () => false,
      hasCached: () => false,
      instantFromCache: false,
      activeNavKey: null as MainNavHref | null,
    };
  }
  return ctx;
}

/**
 * Provider no shell (header + content) para troca rápida das abas.
 * Guarda snapshots em memória, mas monta **apenas a tela ativa** —
 * evita funil/agenda/etc. rodando em background e travando o app.
 */
export function AppPageCacheProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const pageKey = navKeyFromPath(pathname);

  const cacheRef = useRef(new Map<MainNavHref, ReactNode>());
  const lruRef = useRef<MainNavHref[]>([]);
  const [, bump] = useState(0);
  const [optimisticKey, setOptimisticKey] = useState<MainNavHref | null>(null);

  const touchLru = useCallback((key: MainNavHref) => {
    const lru = lruRef.current.filter((k) => k !== key);
    lru.push(key);
    while (lru.length > CACHE_LIMIT) {
      const evict = lru.shift();
      if (evict) cacheRef.current.delete(evict);
    }
    lruRef.current = lru;
  }, []);

  const registerPage = useCallback((key: MainNavHref | null, node: ReactNode) => {
    if (!key) return;
    cacheRef.current.set(key, node);
    touchLru(key);
    // Não bump a cada RSC — o pane ativo já recebe `children` direto.
  }, [touchLru]);

  const hasCached = useCallback((href: string) => {
    const key = navKeyFromPath(href);
    return Boolean(key && cacheRef.current.has(key));
  }, []);

  const getCached = useCallback((key: MainNavHref) => cacheRef.current.get(key), []);

  const showCached = useCallback((href: string) => {
    const key = navKeyFromPath(href);
    if (!key) return false;
    if (key === pageKey) return false;
    const hit = cacheRef.current.has(key);
    if (hit) touchLru(key);
    // Sempre marca a aba destino — evita o funil "voltar" p/ Leads no meio da troca.
    setOptimisticKey(key);
    bump((n) => n + 1);
    return hit;
  }, [pageKey, touchLru]);

  // Navegação real chegou — tira o overlay otimista.
  useLayoutEffect(() => {
    setOptimisticKey(null);
  }, [pageKey]);

  const displayKey = optimisticKey ?? pageKey;
  const instantFromCache =
    optimisticKey != null && cacheRef.current.has(optimisticKey);

  const ctx = useMemo(
    () => ({
      showCached,
      hasCached,
      instantFromCache,
      activeNavKey: displayKey,
      registerPage,
      optimisticKey,
      pageKey,
      getCached,
    }),
    [
      showCached,
      hasCached,
      instantFromCache,
      displayKey,
      registerPage,
      optimisticKey,
      pageKey,
      getCached,
    ],
  );

  return (
    <PageCacheContext.Provider value={ctx}>{children}</PageCacheContext.Provider>
  );
}

/** Área de conteúdo: um único pane montado; cache só para troca instantânea. */
export function AppPageCachePanes({ children }: { children: ReactNode }) {
  const ctx = useContext(PageCacheContext);
  const pathname = usePathname();
  const pageKey = navKeyFromPath(pathname);

  useLayoutEffect(() => {
    ctx?.registerPage(pageKey, children);
  }, [ctx, pageKey, children]);

  if (!ctx || (!pageKey && !ctx.optimisticKey)) {
    return <>{children}</>;
  }

  const { optimisticKey, getCached } = ctx;
  const navigatingAway =
    Boolean(optimisticKey) && optimisticKey !== pageKey;
  const cachedOptimistic = navigatingAway && optimisticKey
    ? getCached(optimisticKey)
    : undefined;

  // Cache hit: troca imediata.
  // Cache miss (1ª visita): skeleton da destino — feedback sem flash de Leads.
  const node = cachedOptimistic
    ?? (navigatingAway && optimisticKey
      ? <MobileRouteSkeleton route={optimisticKey} />
      : children);
  const paneKey = navigatingAway && optimisticKey ? optimisticKey : pageKey;

  return (
    <div className="app-page-cache-stack">
      <div
        key={paneKey ?? 'page'}
        className="app-page-cache-pane"
      >
        {node}
      </div>
    </div>
  );
}
