'use client';

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { MAIN_NAV_HREFS, navKeyFromPath, type MainNavHref } from '@/lib/nav/main-nav';
import { PaneActiveProvider } from '@/lib/nav/pane-activity';

type PageCacheContextValue = {
  /**
   * Ativa a aba destino no mesmo frame.
   * Retorna true se o pane já está montado (switch 100% cliente — sem soft nav).
   */
  showCached: (href: string) => boolean;
  hasCached: (href: string) => boolean;
  /** Aba já montada — esconde pending e permite pular a soft nav do Next. */
  instantFromCache: boolean;
  /** Rota visual ativa (override cliente ∪ pathname). */
  activeNavKey: MainNavHref | null;
  registerPage: (key: MainNavHref | null, node: ReactNode) => void;
  optimisticKey: MainNavHref | null;
  pageKey: MainNavHref | null;
  getCached: (key: MainNavHref) => ReactNode | undefined;
  /** Path visual do shell (pushState sem esperar RSC). */
  shellPath: string;
};

const PageCacheContext = createContext<PageCacheContextValue | null>(null);

/**
 * Cap baixo: panes inativos ainda ocupam memória/React tree.
 * 3 = aba atual + 2 recentes — evita degradar com o uso.
 */
const CACHE_LIMIT = 3;

export function usePageCache() {
  const ctx = useContext(PageCacheContext);
  if (!ctx) {
    return {
      showCached: () => false,
      hasCached: () => false,
      instantFromCache: false,
      activeNavKey: null as MainNavHref | null,
      shellPath: '',
    };
  }
  return ctx;
}

/**
 * Keep-alive real: panes visitados ficam montados com a **mesma** árvore React.
 * Soft nav do Next NÃO substitui o tree (evita remount/RSC no toque).
 * Cache hit = só troca `active` + history.pushState (0 wait de rede).
 */
export function AppPageCacheProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const pageKey = navKeyFromPath(pathname);

  const cacheRef = useRef(new Map<MainNavHref, ReactNode>());
  const lruRef = useRef<MainNavHref[]>([]);
  const [, bump] = useState(0);
  const [optimisticKey, setOptimisticKey] = useState<MainNavHref | null>(null);
  /** Path cliente quando pulamos soft nav (cache hit). */
  const [shellPathOverride, setShellPathOverride] = useState<string | null>(null);

  const touchLru = useCallback((key: MainNavHref) => {
    const lru = lruRef.current.filter((k) => k !== key);
    lru.push(key);
    let evicted = false;
    while (lru.length > CACHE_LIMIT) {
      const evict = lru.shift();
      if (evict) {
        cacheRef.current.delete(evict);
        evicted = true;
      }
    }
    lruRef.current = lru;
    // Desmonta panes evictados (teardown de efeitos/listeners).
    if (evicted) bump((n) => n + 1);
  }, []);

  const registerPage = useCallback((key: MainNavHref | null, node: ReactNode) => {
    if (!key) return;
    const isNew = !cacheRef.current.has(key);
    if (isNew) {
      // Primeira visita: monta o pane uma vez.
      cacheRef.current.set(key, node);
      touchLru(key);
      bump((n) => n + 1);
    }
    // Revisits: DESCARTA o RSC novo — manter a árvore montada (freeze).
    // Evita remount caro quando a soft nav/pushState sincroniza.
    setOptimisticKey((current) => (current === key ? null : current));
    setShellPathOverride((current) => {
      if (!current) return current;
      const currentKey = navKeyFromPath(current);
      return currentKey === key ? null : current;
    });
  }, [touchLru]);

  const hasCached = useCallback((href: string) => {
    const key = navKeyFromPath(href);
    return Boolean(key && cacheRef.current.has(key));
  }, []);

  const getCached = useCallback((key: MainNavHref) => cacheRef.current.get(key), []);

  const showCached = useCallback((href: string) => {
    const key = navKeyFromPath(href);
    if (!key) return false;
    if (key === (navKeyFromPath(shellPathOverride ?? pathname))) return false;
    const hit = cacheRef.current.has(key);
    if (hit) touchLru(key);
    if (typeof performance !== 'undefined' && performance.mark) {
      performance.mark('rm-tab-click');
    }
    setOptimisticKey(key);
    setShellPathOverride(href);
    bump((n) => n + 1);
    if (typeof performance !== 'undefined' && performance.mark) {
      performance.mark('rm-tab-paint');
      try {
        performance.measure('rm-tab-switch', 'rm-tab-click', 'rm-tab-paint');
      } catch {
        /* ignore */
      }
    }
    return hit;
  }, [pathname, shellPathOverride, touchLru]);

  // Soft nav do Next alcançou o path — limpa override.
  useLayoutEffect(() => {
    setShellPathOverride((current) => {
      if (!current) return current;
      return navKeyFromPath(current) === pageKey ? null : current;
    });
    setOptimisticKey((current) => (current === pageKey ? null : current));
  }, [pageKey]);

  // Back/forward do browser.
  useEffect(() => {
    function onPopState() {
      setShellPathOverride(null);
      setOptimisticKey(null);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const shellPath = shellPathOverride ?? pathname;
  const displayKey = optimisticKey ?? navKeyFromPath(shellPath) ?? pageKey;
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
      shellPath,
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
      shellPath,
    ],
  );

  return (
    <PageCacheContext.Provider value={ctx}>{children}</PageCacheContext.Provider>
  );
}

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
      <PaneActiveProvider active={active}>{children}</PaneActiveProvider>
    </div>
  );
});

/**
 * Panes visitados permanecem montados.
 * Sempre renderiza o snapshot congelado — `children` live só semeia na 1ª visita.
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

  const { optimisticKey, getCached, activeNavKey } = ctx;
  const displayKey = activeNavKey ?? pageKey;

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
        // Sempre preferir tree congelado; live children só se ainda não há cache.
        const node = getCached(key) ?? (key === pageKey ? children : null);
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
