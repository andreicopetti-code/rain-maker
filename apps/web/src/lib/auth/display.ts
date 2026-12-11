import type { UserProfile } from '@/app/auth/actions';
import { getInitials } from '@/lib/contacts/utils';

/** Nome usado no avatar do canto superior direito e nas mensagens do RM IA. */
export function profileDisplayName(profile: Pick<UserProfile, 'fullName' | 'email'>): string {
  const name = profile.fullName?.trim();
  if (name) return name;
  const local = profile.email.split('@')[0]?.trim();
  return local || 'Usuário';
}

export function profileInitials(profile: Pick<UserProfile, 'fullName' | 'email'> | null): string {
  return profile ? getInitials(profileDisplayName(profile)) : '?';
}
