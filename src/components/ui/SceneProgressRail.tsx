import { SCENES, useScrollStore } from '../../store/useScrollStore';

/**
 * Progress indicator with strict collision discipline:
 * - On xl+ desktops during Scenes 01–06: slim right-edge chapter rail.
 * - On Scene 07 (Dashboard): COMPLETELY HIDDEN so it never overlaps Reset, Route Finder, or 2D CAD map.
 * - On <xl / mobile during Scenes 01–06: razor-thin horizontal progress bar directly beneath TopNav.
 */
export function SceneProgressRail() {
  const activeScene = useScrollStore((s) => s.activeScene);
  const scrollProgress = useScrollStore((s) => s.scrollProgress);
  const scrollToScene = useScrollStore((s) => s.scrollToScene);

  if (activeScene === 6) return null;

  return (
    <>
      {/* Slim horizontal progress bar for phones, tablets, and compact preview panes */}
      <div
        className="xl:hidden fixed top-14 left-0 right-0 z-30 h-[2px] pointer-events-none"
        style={{ backgroundColor: 'var(--border-subtle)' }}
        aria-hidden="true"
      >
        <div
          className="h-full transition-all duration-150"
          style={{
            width: `${Math.round(scrollProgress * 100)}%`,
            backgroundColor: 'var(--accent-cyan)',
          }}
        />
      </div>

      {/* Dedicated right-edge vertical rail on wide desktop only */}
      <aside
        className="hidden xl:flex fixed right-4 top-1/2 -translate-y-1/2 z-30 flex-col items-end pointer-events-none"
        aria-label="Scroll progress indicator"
      >
        <div className="pointer-events-auto flex flex-col items-end gap-2 cs-panel rounded-[4px] px-2.5 py-2.5">
          {SCENES.map((scene) => {
            const active = scene.index === activeScene;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => scrollToScene(scene.index)}
                className="flex items-center gap-2 cursor-pointer"
                aria-label={`Jump to ${scene.code} ${scene.title}`}
              >
                <span
                  className="text-[10px] font-mono uppercase tracking-wider whitespace-nowrap transition-opacity"
                  style={{
                    color: active ? 'var(--accent-cyan)' : 'var(--text-muted)',
                    opacity: active ? 1 : 0.72,
                  }}
                >
                  {scene.code} {active ? scene.shortLabel : ''}
                </span>
                <span
                  className="block rounded-[1px] transition-all"
                  style={{
                    width: active ? '16px' : '5px',
                    height: '4px',
                    backgroundColor: active ? 'var(--accent-cyan)' : 'var(--border-strong)',
                  }}
                />
              </button>
            );
          })}
          <div
            className="mt-0.5 pt-1.5 w-full text-right text-[10px] font-mono-num border-t"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            {Math.round(scrollProgress * 100)}%
          </div>
        </div>
      </aside>
    </>
  );
}
