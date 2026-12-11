'use client';

import { useRouter } from 'next/navigation';
import { startTransition } from 'react';

export default function AppRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();

  return (
    <div className="app-route-feedback">
      <p role="alert">Não foi possível abrir esta tela.</p>
      <button
        type="button"
        className="app-route-retry"
        onClick={() => {
          startTransition(() => {
            router.refresh();
            reset();
          });
        }}
      >
        Tentar novamente
      </button>
    </div>
  );
}
