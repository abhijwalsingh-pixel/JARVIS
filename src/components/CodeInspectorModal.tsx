import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface CodeInspectorModalProps {
  open: boolean;
  onClose: () => void;
}

const ARCHITECTURE_SUMMARY = `# J.A.R.V.I.S. 3D Hologram & Physics Studio — Modular Architecture

1. src/simulation/physics.ts
   - Pure TypeScript simulation kernel (tested via node:test)
   - Clamped physics parameters: velocity, gravity, mass, thermalOutput, fieldStrength, dragStress, launchAngleDeg
   - Real-time ballistic trajectory integration with quadratic drag & Lorentz magnetic deflection
   - Thermal color spectrum mapping & live engineering telemetry

2. src/three/hologramEngine.ts
   - Isolated Three.js WebGL2 engine with RoomEnvironment PMREM lighting & ACESFilmicToneMapping
   - 6 layered multi-part 3D assemblies (Arc Reactor, Aero Supercar, Orbital Craft, Human Heart, Exosuit Frame, Dipole & Trajectory)
   - Dynamic theme switching (#00f0ff cyan default + custom hex/presets) across Fresnel shaders, emissives, and lights
   - Live trajectory TubeGeometry + velocity vector arrow + explode/assemble tweening

3. server.ts
   - Express + Vite server hosting /api/chat with @google/genai function calling (control_hologram_studio)
   - Optional Google Search grounding & companion Python source viewer (/api/python-source)`;

export function CodeInspectorModal({ open, onClose }: CodeInspectorModalProps) {
  const [tab, setTab] = useState<'python' | 'architecture'>('python');
  const [pythonSource, setPythonSource] = useState<string>('');
  const [lineCount, setLineCount] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || pythonSource) return;
    setLoading(true);
    setError(null);
    fetch('/api/python-source')
      .then((res) => res.json())
      .then((data: { ok: boolean; content?: string; lines?: number; error?: string }) => {
        if (!data.ok || !data.content) {
          throw new Error(data.error || 'Could not load companion Python file.');
        }
        setPythonSource(data.content);
        setLineCount(data.lines ?? data.content.split('\n').length);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to fetch source code.');
      })
      .finally(() => setLoading(false));
  }, [open, pythonSource]);

  if (!open) return null;

  const displayedCode = tab === 'python' ? pythonSource : ARCHITECTURE_SUMMARY;

  async function handleCopy() {
    if (!displayedCode) return;
    await navigator.clipboard.writeText(displayedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Source Code Inspector"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-4xl max-h-[85vh] rounded-lg border border-slate-700 bg-[#060f1d] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('python')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === 'python'
                  ? 'bg-slate-800 text-white border border-slate-600'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              Python HUD Source ({lineCount > 0 ? `${lineCount} lines` : 'loading'})
            </button>
            <button
              type="button"
              onClick={() => setTab('architecture')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === 'architecture'
                  ? 'bg-slate-800 text-white border border-slate-600'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              Web Studio Architecture
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!displayedCode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close code inspector"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-4 bg-[#030811]">
          {tab === 'python' && loading ? (
            <div className="text-sm text-slate-400">Loading build_jarvis_ffefd740.py...</div>
          ) : tab === 'python' && error ? (
            <div className="text-sm text-rose-300">{error}</div>
          ) : (
            <pre className="font-mono-tabular text-xs leading-relaxed text-slate-200 whitespace-pre overflow-x-auto">
              <code>{displayedCode}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
