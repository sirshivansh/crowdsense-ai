import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { X } from 'lucide-react';
import { StadiumScene } from './stadium/StadiumScene';
import { TopNav } from './components/ui/TopNav';
import { SceneProgressRail } from './components/ui/SceneProgressRail';
import { LayerControlDrawer } from './components/ui/LayerControlDrawer';
import { ScrollNarrative } from './components/ui/ScrollNarrative';
import { OperationsDashboard } from './components/ui/OperationsDashboard';
import { ChatbotDrawer } from './components/ui/ChatbotDrawer';
import { useCrowdStore } from './store/useCrowdStore';
import { SCENES, applyThemeToDom, useScrollStore } from './store/useScrollStore';

gsap.registerPlugin(ScrollTrigger);

export function App() {
  const scrollTrackRef = useRef<HTMLDivElement>(null);
  const initBridge = useCrowdStore((s) => s.initBridge);
  const toastQueue = useCrowdStore((s) => s.toastQueue);
  const dismissToast = useCrowdStore((s) => s.dismissToast);
  const mode = useCrowdStore((s) => s.mode);

  const theme = useScrollStore((s) => s.theme);
  const setScrollProgress = useScrollStore((s) => s.setScrollProgress);
  const setActiveScene = useScrollStore((s) => s.setActiveScene);
  const setReducedMotion = useScrollStore((s) => s.setReducedMotion);

  useEffect(() => {
    initBridge();
    applyThemeToDom(theme);
  }, [initBridge, theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [setReducedMotion]);

  // GSAP ScrollTrigger drives camera & architectural reveals ONLY (never mutates simulator state)
  useEffect(() => {
    const track = scrollTrackRef.current;
    if (!track) return;

    const trigger = ScrollTrigger.create({
      trigger: track,
      start: 'top top',
      end: 'bottom bottom',
      scrub: true,
      onUpdate: (self) => {
        setScrollProgress(self.progress);
      },
    });

    return () => {
      trigger.kill();
    };
  }, [setScrollProgress]);

  // Accurate DOM-based active scene tracking so 01–07 rail never drifts from visible cards
  useEffect(() => {
    const syncActiveScene = () => {
      const anchorY = window.innerHeight * 0.42;
      let matchedIdx = 0;
      for (let i = 0; i < SCENES.length; i++) {
        const el = document.getElementById(SCENES[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorY) {
          matchedIdx = i;
        }
      }
      setActiveScene(matchedIdx);
    };

    syncActiveScene();
    window.addEventListener('scroll', syncActiveScene, { passive: true });
    window.addEventListener('resize', syncActiveScene, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncActiveScene);
      window.removeEventListener('resize', syncActiveScene);
    };
  }, [setActiveScene]);

  return (
    <div className="relative min-h-screen overflow-x-clip">
      <TopNav />

      {/* Emergency Banner positioned cleanly beneath compact h-14 header */}
      {mode === 'emergency' && (
        <div
          className="fixed top-14 left-0 right-0 z-40 px-4 py-1 text-center text-[11px] font-mono uppercase tracking-wider font-semibold text-white"
          style={{ backgroundColor: '#c9333c' }}
          role="alert"
        >
          Emergency Evacuation Active — Interior facilities blocked · Dijkstra routing prioritizes Gate A &amp; Gate B
        </div>
      )}

      {/* Pinned Full-Viewport 3D Stadium Background */}
      <div className="fixed inset-0 z-0">
        <StadiumScene />
      </div>

      {/* Scroll Journey Track (0% - 100%) */}
      <div ref={scrollTrackRef} className="relative">
        <ScrollNarrative />
        <OperationsDashboard />
      </div>

      <SceneProgressRail />
      <LayerControlDrawer />
      <ChatbotDrawer />

      {/* Alert Toast Stack */}
      <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 w-72 max-w-[90vw] pointer-events-none">
        {toastQueue.map((toast) => (
          <div
            key={toast.id}
            role="alert"
            className="pointer-events-auto cs-panel rounded-[4px] px-3 py-2 flex items-start justify-between gap-2 text-xs shadow-xl"
            style={{ borderColor: 'rgba(242, 84, 91, 0.55)' }}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss alert"
              className="shrink-0 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
