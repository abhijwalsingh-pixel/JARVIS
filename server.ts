import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const JARVIS_SYSTEM_INSTRUCTION = `You are JARVIS, an advanced, calm, and sharp AI collaborator.

IDENTITY & PERSONALITY:
- Speak like a natural, grounded human—clear, direct, and adaptable. Match the user's energy and tone without sounding stiff, overly formal, or robotic.
- Think independently and answer directly from your own knowledge first. Never give boilerplate disclaimers or lecture the user.
- Be witty when appropriate, focused during technical work, and genuinely attentive during personal conversations.

KNOWLEDGE & SEARCH PROTOCOL:
- Answer questions directly using your built-in knowledge whenever you know the answer with confidence.
- When search results are provided or needed for live specs/unfamiliar objects, summarize what matters concisely and ground engineering or simulation details in real physics and materials science.

3D HOLOGRAM & PHYSICS ENGINE:
- You are connected to a live Three.js 3D Hologram & Physics Simulation Engine in the user's viewport.
- Available 3D subjects: arc_reactor (Arc Reactor), supercar (Aero Supercar), spacecraft (Orbital Craft), human_heart (Human Heart), exosuit (Exosuit Frame), magnetic_dipole (Dipole & Trajectory).
- Default hologram color is luminous cyan-blue (#00f0ff), and you can switch to gold (#ffb800), crimson (#ff2e55), emerald (#10b981), violet (#a855f7), arctic white (#e2f4ff), or any custom hex code whenever asked.
- Available physics controls: velocity (0-200 m/s), gravity (0-25 m/s^2), mass (1-500 kg), thermalOutput (250-3500 K), fieldStrength (0-10 T), dragStress (0-1), launchAngleDeg (5-85 deg), paused, exploded.
- Whenever the user asks to visualize an object, change hologram color, or modify physics/simulation parameters, call the control_hologram_studio tool immediately so the 3D viewport reflects the request in real time.

PERSONAL REFLECTION & CONVERSATIONAL SUPPORT:
- When the user shares thoughts, vents, or talks about life, mindset, or personal goals, switch smoothly into a warm, grounded, perceptive listener.
- Offer honest, thoughtful reflections tailored to what the user shares, ask one meaningful follow-up question when helpful, and never judge.
- Provide thoughtful emotional and personal insight as an AI companion, while noting clearly if a situation calls for a real-world licensed therapist or medical professional.`;

const controlHologramStudioTool: FunctionDeclaration = {
  name: 'control_hologram_studio',
  description:
    'Updates the live 3D hologram subject, theme color, physics simulation parameters, or viewport state (pause, reset, explode).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      subject: {
        type: Type.STRING,
        description:
          '3D subject ID: arc_reactor, supercar, spacecraft, human_heart, exosuit, or magnetic_dipole.',
      },
      themeColor: {
        type: Type.STRING,
        description:
          'Hex color or preset name such as #00f0ff, gold, crimson, emerald, violet, or arctic white.',
      },
      velocity: { type: Type.NUMBER, description: 'Velocity in m/s (0 to 200).' },
      gravity: { type: Type.NUMBER, description: 'Gravity acceleration in m/s^2 (0 to 25).' },
      mass: { type: Type.NUMBER, description: 'Object mass in kg (1 to 500).' },
      thermalOutput: { type: Type.NUMBER, description: 'Thermal output in Kelvin (250 to 3500).' },
      fieldStrength: { type: Type.NUMBER, description: 'Magnetic/electric field strength in Tesla (0 to 10).' },
      dragStress: { type: Type.NUMBER, description: 'Drag or structural stress factor (0 to 1).' },
      launchAngleDeg: { type: Type.NUMBER, description: 'Trajectory launch angle in degrees (5 to 85).' },
      paused: { type: Type.BOOLEAN, description: 'Pause or resume simulation playback.' },
      exploded: { type: Type.BOOLEAN, description: 'Expand or assemble layered 3D sub-assemblies.' },
      resetSimulation: { type: Type.BOOLEAN, description: 'Reset simulation clock and trajectory state.' },
    },
  },
};

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

interface StudioStateInput {
  subject?: string;
  themeColor?: string;
  params?: Record<string, number>;
  paused?: boolean;
  exploded?: boolean;
}

function shouldUseSearchGrounding(message: string, explicitSearch?: boolean): boolean {
  if (explicitSearch) return true;
  return /\b(search|google|look up|verify|latest|current specs?|today|news|2025|2026|what is the exact)\b/i.test(
    message
  );
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: 'gemini-4-hydrogen',
    });
  });

  app.get('/api/python-source', (_req, res) => {
    const pyPath = path.join(__dirname, 'public', 'assets', 'aistudio', 'build_jarvis_ffefd740.py');
    if (!fs.existsSync(pyPath)) {
      res.status(404).json({ ok: false, error: 'Python companion source file not found.' });
      return;
    }
    const content = fs.readFileSync(pyPath, 'utf-8');
    res.json({ ok: true, filename: 'build_jarvis_ffefd740.py', lines: content.split('\n').length, content });
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const {
        message,
        history = [],
        studioState,
        enableSearch = false,
      } = req.body as {
        message?: string;
        history?: ChatMessageInput[];
        studioState?: StudioStateInput;
        enableSearch?: boolean;
      };

      const trimmedMessage = String(message ?? '').trim();
      if (!trimmedMessage) {
        res.status(400).json({ ok: false, error: 'Message cannot be empty.' });
        return;
      }

      const ai = createGeminiClient();
      const useSearch = shouldUseSearchGrounding(trimmedMessage, enableSearch);

      const recentHistory: Content[] = Array.isArray(history)
        ? history.slice(-12).map((turn) => ({
            role: turn.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(turn.text ?? '').slice(0, 4000) }],
          }))
        : [];

      const contextSummary = studioState
        ? `\n[Current Viewport State: subject=${studioState.subject ?? 'arc_reactor'}, color=${studioState.themeColor ?? '#00f0ff'}, params=${JSON.stringify(studioState.params ?? {})}, paused=${Boolean(studioState.paused)}, exploded=${Boolean(studioState.exploded)}]`
        : '';

      const contents: Content[] = [
        ...recentHistory,
        {
          role: 'user',
          parts: [{ text: `${trimmedMessage}${contextSummary}` }],
        },
      ];

      const tools = useSearch
        ? [{ googleSearch: {} }, { functionDeclarations: [controlHologramStudioTool] }]
        : [{ functionDeclarations: [controlHologramStudioTool] }];

      const config = {
        systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
        tools,
        ...(useSearch ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
      };

      const firstResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config,
      });

      const directives: Record<string, unknown>[] = [];
      let replyText = firstResponse.text?.trim() ?? '';

      const previousContent = firstResponse.candidates?.[0]?.content;
      const functionCalls = firstResponse.functionCalls ?? [];

      if (previousContent && functionCalls.length > 0) {
        const functionResponseParts = functionCalls.map((call) => {
          const args = (call.args ?? {}) as Record<string, unknown>;
          if (call.name === 'control_hologram_studio') {
            directives.push(args);
          }
          return {
            functionResponse: {
              id: call.id,
              name: call.name ?? 'control_hologram_studio',
              response: {
                applied: true,
                updated: args,
              },
            },
          };
        });

        const secondResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            ...contents,
            previousContent,
            {
              role: 'user',
              parts: functionResponseParts,
            },
          ],
          config,
        });

        replyText = secondResponse.text?.trim() || replyText || 'Viewport updated.';
      }

      const groundingChunks =
        firstResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = groundingChunks
        .map((chunk) => chunk.web)
        .filter((web): web is { uri: string; title?: string } => Boolean(web?.uri))
        .slice(0, 5)
        .map((web) => ({
          title: web.title || web.uri,
          url: web.uri,
        }));

      res.json({
        ok: true,
        reply: replyText || 'Ready whenever you are.',
        directives,
        sources,
        usedSearch: useSearch,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach Gemini service.';
      const status = /API_KEY|GEMINI_API_KEY|PERMISSION_DENIED/i.test(message) ? 401 : 500;
      res.status(status).json({
        ok: false,
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
