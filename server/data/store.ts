import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import type { DefectRecord, DemoScenario, Dossier } from '../../shared/types.js';

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'tengah-bto',
    shortLabel: '01 · Tengah BTO Tile',
    unitLabel: 'Blk 128A Tengah Garden #08-42',
    propertyType: 'HDB BTO Key Collection',
    roomZone: 'Living Room Floor (600×600 Homogeneous Tile)',
    headline: 'Living Room Tile Hollowness & Chipped Lippage',
    subtitle: 'Tap Tile A1 (solid baseline) then Tile B2 (hollow cavity) to trigger calibrated FFT + Gemini 4 inspection.',
    imageUrl: '/assets/samples/tengah-bto-defect.jpg',
    shoddyFixImageUrl: '/assets/samples/tengah-bto-shoddy-fix.jpg',
    shoddyFixLabel: 'Contractor Claim #1 — Messy Cement Smear (Catch Shortcut)',
    properFixImageUrl: '/assets/samples/tengah-bto-proper-fix.jpg',
    properFixLabel: 'Contractor Claim #2 — Flush Tile Replacement (CONQUAS Pass)',
    hint: 'Click any tile marker on the floor to fire real impact-echo audio through the live WebAudio FFT engine.',
    hotspots: [
      {
        id: 'tile-a1',
        label: 'Tile A1 (Left)',
        xPct: 24,
        yPct: 58,
        expectedKind: 'solid',
        audioUrl: '/assets/samples/tap-solid-a1.wav',
        description: 'Bonded homogeneous tile — use to calibrate Solid Baseline.',
      },
      {
        id: 'tile-b2',
        label: 'Tile B2 (Chipped Lippage)',
        xPct: 52,
        yPct: 48,
        expectedKind: 'hollow',
        audioUrl: '/assets/samples/tap-hollow-b2.wav',
        description: 'Chipped corner, raised lippage & crumbling grout — suspected hollow mortar void.',
      },
      {
        id: 'tile-c1',
        label: 'Tile C1 (Foreground)',
        xPct: 42,
        yPct: 82,
        expectedKind: 'solid',
        audioUrl: '/assets/samples/tap-solid-c1.wav',
        description: 'Adjacent foreground tile — solid bond control.',
      },
    ],
  },
  {
    id: 'punggol-wall',
    shortLabel: '02 · Punggol BTO Wall',
    unitLabel: 'Blk 409B Punggol Northshore #14-118',
    propertyType: 'HDB BTO Key Collection',
    roomZone: 'Master Bedroom Window Wall (Skim-Coat Plaster)',
    headline: 'Diagonal Hairline Plaster Crack & Hollow Skim-Coat',
    subtitle: 'Tap solid RC wall (W1) vs. blistered diagonal crack zone (W2) to inspect delamination & CONQUAS §4.2.1.',
    imageUrl: '/assets/samples/punggol-wall-defect.jpg',
    shoddyFixImageUrl: '/assets/samples/punggol-wall-shoddy-fix.jpg',
    shoddyFixLabel: 'Contractor Claim #1 — Raised Putty Ridge (Catch Shortcut)',
    properFixImageUrl: '/assets/samples/punggol-wall-proper-fix.jpg',
    properFixLabel: 'Contractor Claim #2 — V-Groove Mesh & Flush Repaint (Pass)',
    hint: 'Click W1 for solid concrete wall baseline, then W2 along the diagonal crack to detect plaster delamination.',
    hotspots: [
      {
        id: 'wall-w1',
        label: 'Zone W1 (Solid RC)',
        xPct: 20,
        yPct: 45,
        expectedKind: 'solid',
        audioUrl: '/assets/samples/tap-wall-solid.wav',
        description: 'Sound reinforced-concrete plaster — solid reference baseline.',
      },
      {
        id: 'wall-w2',
        label: 'Zone W2 (Blistered Crack)',
        xPct: 52,
        yPct: 46,
        expectedKind: 'hollow',
        audioUrl: '/assets/samples/tap-wall-hollow.wav',
        description: '40cm diagonal crack with blistered skim-coat — suspected hollow pocket.',
      },
    ],
  },
  {
    id: 'rental-handover',
    shortLabel: '03 · Rental Deposit',
    unitLabel: 'Tiong Bahru Walk Apt #05-09 (Lease Handover)',
    propertyType: 'Rental Handover',
    roomZone: 'Kitchen Lower Cabinet & Under-Sink Kickboard',
    headline: 'Misaligned Cabinet Door & Damp Kickboard Seepage',
    subtitle: 'Document pre-existing defects at lease move-in to protect your S$3,000 security deposit.',
    imageUrl: '/assets/samples/rental-handover-defect.jpg',
    shoddyFixImageUrl: '/assets/samples/rental-handover-shoddy-fix.jpg',
    shoddyFixLabel: 'Contractor Claim #1 — Silicone Smear & Crooked Door (Fail)',
    properFixImageUrl: '/assets/samples/rental-handover-proper-fix.jpg',
    properFixLabel: 'Contractor Claim #2 — Plumbed Hinge & New Kickboard (Pass)',
    hint: 'Click Panel L1 (dry laminate) then Zone K2 (water-damaged swollen kickboard & crooked gap).',
    hotspots: [
      {
        id: 'cab-l1',
        label: 'Panel L1 (Dry Door)',
        xPct: 36,
        yPct: 38,
        expectedKind: 'solid',
        audioUrl: '/assets/samples/tap-cabinet-solid.wav',
        description: 'Dry intact laminate door panel — baseline.',
      },
      {
        id: 'cab-k2',
        label: 'Zone K2 (Crooked Gap + Damp Kickboard)',
        xPct: 54,
        yPct: 63,
        expectedKind: 'hollow',
        audioUrl: '/assets/samples/tap-cabinet-damp.wav',
        description: '8mm crooked door misalignment & swollen damp seepage along toe-kick.',
      },
    ],
  },
];

const PERSIST_PATH = path.resolve(process.cwd(), 'data/runtime-dossiers.json');

class DossierStore {
  private dossiers = new Map<string, Dossier>();
  private subscribers = new Map<string, Set<Response>>();

  constructor() {
    this.loadFromDisk();
    this.ensureDefaultDossiers();
  }

  private loadFromDisk() {
    if (!fs.existsSync(PERSIST_PATH)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(PERSIST_PATH, 'utf8')) as Dossier[];
      for (const d of raw) {
        if (d?.id) this.dossiers.set(d.id, d);
      }
    } catch {
      // ignore corrupted runtime store
    }
  }

  private persistToDisk() {
    try {
      fs.mkdirSync(path.dirname(PERSIST_PATH), { recursive: true });
      fs.writeFileSync(PERSIST_PATH, JSON.stringify([...this.dossiers.values()], null, 2));
    } catch {
      // non-fatal
    }
  }

  private ensureDefaultDossiers() {
    for (const s of DEMO_SCENARIOS) {
      const id = `sg-${s.id}`;
      if (!this.dossiers.has(id)) {
        const now = new Date().toISOString();
        this.dossiers.set(id, {
          id,
          unitLabel: s.unitLabel,
          propertyType: s.propertyType,
          inspectorMode: 'TapCheck Gemini 4 Instrument',
          interactionChain: [],
          defects: [],
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }

  get(id: string): Dossier | undefined {
    return this.dossiers.get(id);
  }

  getOrCreate(id: string, defaults?: Partial<Dossier>): Dossier {
    let existing = this.dossiers.get(id);
    if (!existing) {
      const now = new Date().toISOString();
      existing = {
        id,
        unitLabel: defaults?.unitLabel ?? 'Singapore Residential Unit',
        propertyType: defaults?.propertyType ?? 'HDB BTO Key Collection',
        inspectorMode: 'TapCheck Gemini 4 Instrument',
        interactionChain: [],
        defects: [],
        createdAt: now,
        updatedAt: now,
      };
      this.dossiers.set(id, existing);
      this.persistToDisk();
    }
    return existing;
  }

  upsertDefect(dossierId: string, defect: DefectRecord, interactionId?: string): Dossier {
    const dossier = this.getOrCreate(dossierId);
    const idx = dossier.defects.findIndex((d) => d.id === defect.id);
    if (idx >= 0) {
      dossier.defects[idx] = defect;
    } else {
      dossier.defects.unshift(defect);
    }
    if (interactionId && !dossier.interactionChain.includes(interactionId)) {
      dossier.interactionChain.push(interactionId);
    }
    dossier.updatedAt = new Date().toISOString();
    this.persistToDisk();
    this.broadcast(dossierId, 'dossier_sync', dossier);
    return dossier;
  }

  subscribe(dossierId: string, res: Response): () => void {
    let set = this.subscribers.get(dossierId);
    if (!set) {
      set = new Set();
      this.subscribers.set(dossierId, set);
    }
    set.add(res);
    return () => {
      set?.delete(res);
    };
  }

  broadcast(dossierId: string, event: string, data: unknown) {
    const set = this.subscribers.get(dossierId);
    if (!set || set.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }
}

export const dossierStore = new DossierStore();
