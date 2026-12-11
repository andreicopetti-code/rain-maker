export async function fetchShellStatus<T>(
  resource: 'billing' | 'unread' | 'trash',
  options: { funnelId?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const query = new URLSearchParams({ resource });
  if (options.funnelId) query.set('funnelId', options.funnelId);
  const response = await fetch(`/api/shell?${query}`, {
    cache: 'no-store',
    signal: options.signal,
  });
  if (!response.ok) throw new Error('Não foi possível consultar o estado do menu');
  return response.json() as Promise<T>;
}
