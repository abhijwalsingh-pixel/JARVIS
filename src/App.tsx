import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomControlDock } from './components/BottomControlDock';
import { ChatDrawer } from './components/ChatDrawer';
import { CodeInspectorModal } from './components/CodeInspectorModal';
import { HologramViewport } from './components/HologramViewport';
import { type DockTab, TopBar } from './components/TopBar';
import {
  DEFAULT_PHYSICS_PARAMS,
  type HologramSubjectId,
  type PhysicsParams,
  SUBJECTS,
  type StudioDirectiveInput,
  type TelemetrySnapshot,
  applyStudioDirective,
  computeTelemetry,
  hexToRgb,
  resolveThemeHex,
  sanitizePhysicsParams,
} from './simulation/physics';
import { HologramEngine } from './three/hologramEngine';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HologramEngine | null>(null);

  const [subjectId, setSubjectId] = useState<HologramSubjectId>('arc_reactor');
  const [themeColor, setThemeColor] = useState<string>('#00f0ff');
  const [params, setParams] = useState<PhysicsParams>(DEFAULT_PHYSICS_PARAMS);
  const [paused, setPaused] = useState<boolean>(false);
  const [exploded, setExploded] = useState<boolean>(false);

  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [dockTab, setDockTab] = useState<DockTab>('physics');
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [codeModalOpen, setCodeModalOpen] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(() =>
    computeTelemetry(DEFAULT_PHYSICS_PARAMS, 0)
  );

  const currentSubject = useMemo(
    () => SUBJECTS.find((s) => s.id === subjectId) ?? SUBJECTS[0],
    [subjectId]
  );

  // Initialize Three.js HologramEngine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new HologramEngine(container, DEFAULT_PHYSICS_PARAMS, {
      onTelemetry: (snap) => setTelemetry(snap),
      onWebGLStatus: (status) => {
        if (!status.available) {
          setWebglError(status.message ?? 'WebGL is unavailable in this browser.');
        } else {
          setWebglError(null);
        }
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync CSS accent variables with active hologram theme color
  useEffect(() => {
    const hex = resolveThemeHex(themeColor);
    const { r, g, b } = hexToRgb(hex);
    document.documentElement.style.setProperty('--holo-accent', hex);
    document.documentElement.style.setProperty('--holo-accent-rgb', `${r} ${g} ${b}`);
    engineRef.current?.setThemeColor(hex);
  }, [themeColor]);

  // Sync subject, physics, pause, and explode state to Three.js engine
  useEffect(() => {
    engineRef.current?.setSubject(subjectId);
  }, [subjectId]);

  useEffect(() => {
    engineRef.current?.setPhysicsParams(params);
    setTelemetry((prev) => computeTelemetry(params, prev.simClockS));
  }, [params]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    engineRef.current?.setExploded(exploded);
  }, [exploded]);

  // Keyboard shortcuts (H to toggle dock, Space to pause/resume)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectSubject = useCallback((id: HologramSubjectId) => {
    setSubjectId(id);
    const meta = SUBJECTS.find((s) => s.id === id);
    if (meta) {
      setParams((prev) => sanitizePhysicsParams({ ...prev, ...meta.defaultParams }));
    }
  }, []);

  const handleSelectThemeColor = useCallback((hex: string) => {
    setThemeColor(resolveThemeHex(hex));
  }, []);

  const handleUpdateParam = useCallback(<K extends keyof PhysicsParams>(key: K, value: number) => {
    setParams((prev) => sanitizePhysicsParams({ ...prev, [key]: value }));
  }, []);

  const handleResetView = useCallback(() => {
    engineRef.current?.resetView();
  }, []);

  const handleResetSimulation = useCallback(() => {
    const meta = SUBJECTS.find((s) => s.id === subjectId);
    const base = sanitizePhysicsParams({
      ...DEFAULT_PHYSICS_PARAMS,
      ...(meta?.defaultParams ?? {}),
    });
    setParams(base);
    setPaused(false);
    setExploded(false);
    engineRef.current?.resetSimulation();
  }, [subjectId]);

  const handleSelectDockTab = useCallback((tab: DockTab) => {
    setDockTab(tab);
    setDockOpen(true);
  }, []);

  const handleApplyDirectives = useCallback(
    (directives: StudioDirectiveInput[]) => {
      let nextState = {
        subject: subjectId,
        themeColor,
        params,
        paused,
        exploded,
      };
      let shouldReset = false;

      for (const directive of directives) {
        nextState = applyStudioDirective(nextState, directive);
        if (directive.resetSimulation) {
          shouldReset = true;
        }
      }

      setSubjectId(nextState.subject);
      setThemeColor(nextState.themeColor);
      setParams(nextState.params);
      setPaused(nextState.paused);
      setExploded(nextState.exploded);

      if (shouldReset) {
        engineRef.current?.resetSimulation();
      }
    },
    [subjectId, themeColor, params, paused, exploded]
  );

  const studioSnapshot = useMemo(
    () => ({
      subject: subjectId,
      themeColor,
      params: { ...params },
      paused,
      exploded,
    }),
    [subjectId, themeColor, params, paused, exploded]
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#030811] text-slate-100 overflow-hidden">
      <TopBar
        activeTab={dockTab}
        dockOpen={dockOpen}
        chatOpen={chatOpen}
        onSelectDockTab={handleSelectDockTab}
        onToggleChat={() => setChatOpen((prev) => !prev)}
        onOpenCodeModal={() => setCodeModalOpen(true)}
        onResetView={handleResetView}
      />

      <div className="flex-1 min-h-0 flex flex-row relative">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <HologramViewport
            mountRef={mountRef}
            subject={currentSubject}
            themeColor={themeColor}
            params={params}
            telemetry={telemetry}
            paused={paused}
            exploded={exploded}
            webglError={webglError}
          />

          <BottomControlDock
            open={dockOpen}
            activeTab={dockTab}
            subjectId={subjectId}
            themeColor={themeColor}
            params={params}
            telemetry={telemetry}
            paused={paused}
            exploded={exploded}
            onToggleOpen={() => setDockOpen((prev) => !prev)}
            onChangeTab={setDockTab}
            onSelectSubject={handleSelectSubject}
            onSelectThemeColor={handleSelectThemeColor}
            onUpdateParam={handleUpdateParam}
            onTogglePaused={() => setPaused((prev) => !prev)}
            onStep={() => {
              setPaused(true);
              engineRef.current?.stepSimulation(0.25);
            }}
            onToggleExploded={() => setExploded((prev) => !prev)}
            onResetSimulation={handleResetSimulation}
          />
        </div>

        <ChatDrawer
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          studioSnapshot={studioSnapshot}
          onApplyDirectives={handleApplyDirectives}
        />
      </div>

      <CodeInspectorModal open={codeModalOpen} onClose={() => setCodeModalOpen(false)} />
    </div>
  );
}
