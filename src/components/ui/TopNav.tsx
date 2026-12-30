import { Moon, Sun, ShieldAlert } from 'lucide-react';
import { SCENES, useScrollStore } from '../../store/useScrollStore';
import { useCrowdStore } from '../../store/useCrowdStore';

export function TopNav() {
  const activeScene = useScrollStore((s) => s.activeScene);
  const theme = useScrollStore((s) => s.theme);
  const toggleTheme = useScrollStore((s) => s.toggleTheme);
  const scrollToScene = useScrollStore((s) => s.scrollToScene);
  const mode = useCrowdStore((s) => s.mode);
  const toggleEmergency = useCrowdStore((s) => s.toggleEmergency);

  const isEmergency = mode === 'emergency';
  const navTargets = [0, 1, 2, 3, 4, 6];

  return (
    <header
      className="fixed top-0 left-0 right-0 z-40 h-14 px-4 sm:px-6 flex items-center justify-between gap-3 border-b transition-colors"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: isEmergency ? 'rgba(242, 84, 91, 0.6)' : 'var(--border-subtle)',
      }}
    >
      {/* Brand Wordmark */}
      <button
        type="button"
        onClick={() => scrollToScene(0)}
        className="font-display text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer"
        style={{ color: 'var(--text-primary)' }}
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke={isEmergency ? '#f2545b' : 'var(--accent-cyan)'}
          strokeWidth="2"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="14" rx="7" />
          <line x1="12" y1="5" x2="12" y2="19" />
          <circle cx="12" cy="12" r="2.2" />
        </svg>
        <span>
          CrowdSense <span style={{ color: isEmergency ? '#f2545b' : 'var(--accent-cyan)' }}>AI</span>
        </span>
      </button>

      {/* Single-row Desktop Navigation */}
      <nav className="hidden lg:flex items-center gap-5" aria-label="Stadium journey chapters">
        {navTargets.map((idx) => {
          const s = SCENES[idx];
          const isActive = activeScene === idx || (idx === 4 && activeScene === 5);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToScene(idx)}
              className="text-xs font-medium uppercase tracking-wider whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer"
              style={{
                color: isActive ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                borderBottom: isActive ? '2px solid var(--accent-cyan)' : '2px solid transparent',
              }}
            >
              {s.shortLabel}
            </button>
          );
        })}
        <a
          href="/admin.html"
          className="text-xs font-medium uppercase tracking-wider whitespace-nowrap shrink-0 py-1 transition-colors hover:opacity-80"
          style={{ color: 'var(--text-muted)' }}
        >
          Admin
        </a>
      </nav>

      {/* Theme Toggle + Emergency CTA */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="h-8 w-8 rounded-[4px] flex items-center justify-center transition-colors cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface-alt)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>

        <button
          type="button"
          onClick={toggleEmergency}
          className="h-8 px-3 rounded-[4px] text-[11px] font-mono font-semibold uppercase tracking-wide whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer"
          style={{
            backgroundColor: isEmergency ? '#c9333c' : 'rgba(242, 84, 91, 0.14)',
            border: `1px solid ${isEmergency ? '#f2545b' : 'rgba(242, 84, 91, 0.45)'}`,
            color: isEmergency ? '#ffffff' : 'var(--status-high)',
          }}
        >
          <ShieldAlert size={13} aria-hidden="true" />
          <span className="hidden sm:inline">{isEmergency ? 'End Emergency' : 'Emergency Mode'}</span>
          <span className="sm:hidden">{isEmergency ? 'End Evac' : 'Evac'}</span>
        </button>
      </div>
    </header>
  );
}
