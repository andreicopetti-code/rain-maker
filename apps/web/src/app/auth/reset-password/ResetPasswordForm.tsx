'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { AuthBrandMark } from '@/components/auth/AuthBrandMark';
import { PasswordInput } from '@/components/auth/PasswordInput';

function mapUpdateError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('same password')) {
    return 'A nova senha deve ser diferente da anterior.';
  }
  if (m.includes('session') || m.includes('jwt') || m.includes('token')) {
    return 'Link expirado ou inválido. Solicite um novo link de recuperação.';
  }
  return message;
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError(mapUpdateError(updateError.message));
      setLoading(false);
      return;
    }

    router.push('/funil');
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-8 text-center">
          <AuthBrandMark />
          <p className="mt-4 text-sm text-slate-500">Defina sua nova senha</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <PasswordInput
            id="password"
            label="Nova senha"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres"
          />

          <PasswordInput
            id="confirm"
            label="Confirmar senha"
            required
            minLength={6}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Repita a senha"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {loading ? 'Salvando…' : 'Salvar nova senha'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Link expirado?{' '}
          <Link href="/auth/forgot-password" className="font-semibold text-blue-600 hover:underline">
            Solicitar novo link
          </Link>
        </p>
      </div>
    </div>
  );
}
