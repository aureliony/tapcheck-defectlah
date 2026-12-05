import type { IncomingMessage } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { getApiKey } from './client.js';

const LIVE_WS_ENDPOINT =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

/**
 * Server-side WebSocket proxy to gemini-4-live (BidiGenerateContent).
 * - Never exposes GEMINI_API_KEY to the browser.
 * - Configures TapCheck's hands-free BTO/Rental acoustic + visual inspector persona.
 * - Registers live function declarations so Gemini 4 Live can directly trigger
 *   spatial defect pinning, raw acoustic tap probes, and pass-spec rendering!
 */
export function attachGeminiLiveProxy(server: import('node:http').Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws/live') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs) => {
    let upstreamWs: WebSocket | null = null;
    let isClosed = false;

    const sendClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const apiKey = getApiKey();
      upstreamWs = new WebSocket(`${LIVE_WS_ENDPOINT}?key=${encodeURIComponent(apiKey)}`);
    } catch (err) {
      sendClient({ type: 'error', message: String(err) });
      clientWs.close();
      return;
    }

    upstreamWs.on('open', () => {
      const setupMsg = {
        setup: {
          model: 'models/gemini-4-live',
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Aoede',
                },
              },
            },
          },
          systemInstruction: {
            parts: [
              {
                text: `You are TapCheck, a sharp, concise Singapore BCA CONQUAS architectural & acoustic defect inspector assisting a homeowner or renter live hands-free.
Rules:
- Keep every spoken reply crisp, warm, and authoritative (1–2 sentences max!).
- When you hear a hollow tile knock or receive acoustic telemetry showing HOLLOW_CONFIRMED (peak frequency ~400–1600Hz, long T20 decay >55ms), IMMEDIATELY interrupt/announce the hollow void, cite BCA CONQUAS zero-hollowness tolerance, and call pin_and_inspect.
- When you hear a solid high-frequency click (>2500Hz, T20 <35ms), confirm "Solid bond, CONQUAS pass."
- Use your tools proactively whenever the user asks to pin a defect, run a raw tap probe, generate a CONQUAS Pass Spec, or prepare a Mandarin/Malay contractor voice note.`,
              },
            ],
          },
          tools: [
            {
              functionDeclarations: [
                {
                  name: 'pin_and_inspect',
                  description:
                    'Freeze the current inspection frame, run Robotics-ER spatial defect pinning, Embedding-2 BCA CONQUAS matching, and add the defect to the live dossier.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      focusHint: {
                        type: 'STRING',
                        description: 'Specific defect to pinpoint, e.g. hollow floor tile corner or diagonal wall crack',
                      },
                    },
                    required: ['focusHint'],
                  },
                },
                {
                  name: 'start_tap_probe',
                  description:
                    'Temporarily switch the client mic into raw 48kHz un-suppressed Acoustic Tap Probe mode for 3 seconds to capture a clean coin/rod tile tap.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      tileLabel: {
                        type: 'STRING',
                        description: 'Label of the tile or wall area being tapped',
                      },
                    },
                  },
                },
                {
                  name: 'dispatch_contractor_voice',
                  description:
                    'Generate a multilingual contractor WhatsApp voice dispatch for the active defect.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      language: {
                        type: 'STRING',
                        enum: ['zh', 'ms', 'en', 'sg'],
                        description: 'Target language for contractor audio dispatch',
                      },
                    },
                    required: ['language'],
                  },
                },
              ],
            },
          ],
        },
      };

      upstreamWs?.send(JSON.stringify(setupMsg));
    });

    upstreamWs.on('message', (raw) => {
      if (isClosed) return;
      const str = raw.toString('utf8');
      // Relay raw Gemini Live frames cleanly to browser
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(str);
      }
    });

    upstreamWs.on('error', (err) => {
      sendClient({ type: 'error', message: `Gemini 4 Live upstream error: ${err.message}` });
    });

    upstreamWs.on('close', (code, reason) => {
      if (!isClosed) {
        sendClient({ type: 'upstream_closed', code, reason: reason.toString('utf8') });
        clientWs.close();
      }
    });

    clientWs.on('message', (raw) => {
      if (!upstreamWs || upstreamWs.readyState !== WebSocket.OPEN) return;
      const str = raw.toString('utf8');
      upstreamWs.send(str);
    });

    clientWs.on('close', () => {
      isClosed = true;
      if (upstreamWs && upstreamWs.readyState === WebSocket.OPEN) {
        upstreamWs.close();
      }
    });
  });
}
