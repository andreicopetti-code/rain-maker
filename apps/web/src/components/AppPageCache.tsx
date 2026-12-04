'use client';

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { MAIN_NAV_HREFS, navKeyFromPath, type MainNavHref } from '@/lib/nav/main-nav';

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

/** Quantas rotas manter montadas (LRU). Inativas ficam `display:none` + inert. */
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
 * Provider no shell para troca instantânea das abas.
 * Snapshots em memória + panes visitados **permanecem montados** (keep-alive):
 * 2ª visita = só troca de visibilidade, sem remount da árvore.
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
    // Destino chegou — encerra otimista (sem frame intermediário).
    setOptimisticKey((current) => (current === key ? null : current));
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
    // Sempre marca destino — tab bar acompanha o toque na hora.
    setOptimisticKey(key);
    bump((n) => n + 1);
    return hit;
  }, [pageKey, touchLru]);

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

/** Pane isolado: memo evita re-render de abas inativas quando o shell atualiza. */
const CachePane = memo(function CachePane({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`app-page-cache-pane${active ? ' is-active' : ' is-inactive'}`}
      hidden={!active}
      aria-hidden={!active}
      {...(!active ? { inert: true } : {})}
    >
      {children}
    </div>
  );
});

/**
 * Keep-alive: panes visitados ficam montados; troca = visibilidade.
 * Cache miss: mantém a tela atual visível até o destino existir no cache.
 */
export function AppPageCachePanes({ children }: { children: ReactNode }) {
  const ctx = useContext(PageCacheContext);
  const pathname = usePathname();
  const pageKey = navKeyFromPath(pathname);

  useLayoutEffect(() => {
    if (!ctx || !pageKey) return;
    ctx.registerPage(pageKey, children);
  }, [ctx, pageKey, children]);

  if (!ctx || (!pageKey && !ctx.optimisticKey)) {
    return <>{children}</>;
  }

  const { optimisticKey, getCached } = ctx;
  const displayKey = optimisticKey ?? pageKey;

  // Miss: destino ainda sem snapshot — não esconder a tela atual.
  const optimisticReady =
    !optimisticKey ||
    optimisticKey === pageKey ||
    getCached(optimisticKey) != null;
  const activeKey = optimisticReady ? displayKey : pageKey;

  const keys = MAIN_NAV_HREFS.filter(
    (k) => k === activeKey || k === pageKey || getCached(k) != null,
  );

  return (
    <div className="app-page-cache-stack">
      {keys.map((key) => {
        const active = key === activeKey;
        const node =
          key === pageKey && !optimisticKey
            ? children
            : (getCached(key) ?? null);
        if (!node) return null;
        return (
          <CachePane key={key} active={active}>
            {node}
          </CachePane>
        );
      })}
    </div>
  );
}
