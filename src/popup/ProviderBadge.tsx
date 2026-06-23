import type { ProviderId } from '@/lib/types';

const META: Record<ProviderId, { letter: string; color: string; name: string }> = {
  slack: { letter: 'S', color: '#4A154B', name: 'Slack' },
  teams: { letter: 'T', color: '#4B53BC', name: 'Microsoft Teams' },
  gchat: { letter: 'G', color: '#1A73E8', name: 'Google Chat' },
};

export function ProviderBadge({ provider }: { provider: ProviderId }) {
  const m = META[provider];
  return (
    <span className="badge" style={{ background: m.color }} title={m.name}>
      {m.letter}
    </span>
  );
}
