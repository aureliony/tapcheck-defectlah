import fs from 'node:fs';
import path from 'node:path';
import type { ConquasClause, ConquasMatch } from '../../shared/types.js';
import { embedContent } from './client.js';

/**
 * Curated Singapore BCA CONQUAS (Construction Quality Assessment System)
 * Architectural Works defect taxonomy for HDB BTO, Condo TOP & Rental Handover.
 */
export const CONQUAS_TAXONOMY: ConquasClause[] = [
  {
    code: 'CONQUAS §4.1.1 — Floor Tile Hollowness',
    category: 'Flooring & Tiling',
    title: 'Hollow / Debonded Ceramic or Homogeneous Floor Tile',
    tolerance: 'Zero hollow sound on tapping (no debonded mortar void permitted in habitable floor tiles).',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [450, 850],
    severity: 'CRITICAL',
    description:
      'Floor tile produces hollow drum resonance under coin/tapping-rod impact-echo test indicating adhesive void or mortar debonding underneath.',
    rectificationMethod:
      'Hack out affected tile cleanly without damaging adjacent edges, clean substrate, full-bed notched-trowel polymer adhesive re-lay, match grout flush.',
  },
  {
    code: 'CONQUAS §4.1.2 — Tile Lippage & Edge Chipping',
    category: 'Flooring & Tiling',
    title: 'Uneven Tile Lippage (>1mm) or Chipped Tile Corner',
    tolerance: 'Adjacent tile lippage must not exceed 1.0 mm; zero visible chipped corners or cracked tile edges.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [350, 680],
    severity: 'MAJOR',
    description:
      'Chipped ceramic/porcelain tile corner, protruding edge lippage casting shadow, or crumbling recessed grout line.',
    rectificationMethod:
      'Replace chipped tile with same batch lot, level flush within ≤1mm lippage using leveling clips, re-grout evenly with colour-matched non-shrink grout.',
  },
  {
    code: 'CONQUAS §4.1.3 — Grout Joint Alignment & Void',
    category: 'Flooring & Tiling',
    title: 'Cracked, Missing, or Uneven Grout Joint',
    tolerance: 'Consistent joint width aligned straight within 2mm over 1.2m; full grout fill with no pinholes or colour blotching.',
    liabilityDefault: 'Contractor Rework',
    estCostSgd: [180, 350],
    severity: 'MINOR',
    description:
      'Crumbling, recessed, discoloured, or smeared cement grout line along floor or wall tile joints.',
    rectificationMethod:
      'Rake out defective grout minimum 3mm deep, vacuum joint, re-grout cleanly with matching waterproof grout and wipe haze off tile face.',
  },
  {
    code: 'CONQUAS §4.1.4 — Floor Evenness & Ponding',
    category: 'Flooring & Tiling',
    title: 'Wet Area Water Ponding or Inadequate Fall to Floor Trap',
    tolerance: 'Floor surface evenness ≤3mm per 1.2m; zero standing water ponding in bathroom/balcony wet zones.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [600, 1400],
    severity: 'CRITICAL',
    description:
      'Water pools around bathroom or kitchen floor trap instead of draining cleanly due to reverse gradient or depressed tile.',
    rectificationMethod:
      'Re-screed affected wet-zone floor slope toward floor trap, re-apply waterproofing membrane, and re-tile flush.',
  },
  {
    code: 'CONQUAS §4.2.1 — Internal Wall Hairline Plaster Crack',
    category: 'Internal Walls & Plaster',
    title: 'Diagonal or Vertical Hairline Plaster / Skim-Coat Crack',
    tolerance: 'Zero visible cracks, crazing, or blistering on finished plastered/skim-coated wall surfaces under normal daylight.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [280, 550],
    severity: 'MAJOR',
    description:
      'Diagonal or vertical hairline crack radiating from window frame, door lintel, or concrete-brick wall junction with peeling or blistering paint.',
    rectificationMethod:
      'V-groove crack 5mm wide, apply alkaline-resistant fibreglass mesh tape, fill with non-shrink elastomeric filler, skim-coat flush, sand smooth, and repaint full wall corner-to-corner.',
  },
  {
    code: 'CONQUAS §4.2.2 — Wall Plaster Hollowness / Delamination',
    category: 'Internal Walls & Plaster',
    title: 'Hollow / Delaminated Wall Skim-Coat or Plaster Pocket',
    tolerance: 'Zero hollow sound on wall tapping; firm adhesion between plaster and RC/block substrate.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [380, 750],
    severity: 'CRITICAL',
    description:
      'Delaminated interior wall plaster or skim-coat pocket that sounds hollow under impact tapping and risks spalling or flaking.',
    rectificationMethod:
      'Hack off debonded plaster back to sound substrate, apply bonding agent, re-plaster flush, skim-coat, and repaint full panel.',
  },
  {
    code: 'CONQUAS §4.2.3 — Wall Evenness & Patch Ridge',
    category: 'Internal Walls & Plaster',
    title: 'Uneven Skim-Coat Patch, Putty Ridge, or Sheen Mismatch',
    tolerance: 'Surface evenness ≤3mm per 1.2m straightedge; uniform paint sheen and tone with no visible touch-up patches.',
    liabilityDefault: 'Contractor Rework',
    estCostSgd: [220, 420],
    severity: 'MINOR',
    description:
      'Rough smeared putty ridge, brush marks, or mismatched white touch-up paint visible in glancing window daylight.',
    rectificationMethod:
      'Feather-sand proud ridge flush with 180–240 grit, skim-coat smoothly, seal primer, and roll full wall plane corner-to-corner with matching paint code.',
  },
  {
    code: 'CONQUAS §4.2.4 — Wall Dampness & Efflorescence',
    category: 'Internal Walls & Plaster',
    title: 'Water Seepage Stain, Bubbling Paint, or Efflorescence',
    tolerance: 'Zero dampness, water staining, salt efflorescence, or blistered paint on internal walls and ceilings.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [650, 1600],
    severity: 'CRITICAL',
    description:
      'Brownish water stain, chalky salt efflorescence, or damp blistering along lower wall, window sill, or bathroom partition.',
    rectificationMethod:
      'Trace and seal moisture ingress (external sealant / concealed pipe / waterproofing), dry wall below 15% moisture, apply anti-alkali sealer and repaint.',
  },
  {
    code: 'CONQUAS §4.3.1 — Cabinet Door & Carpentry Alignment',
    category: 'Doors, Windows & Joinery',
    title: 'Misaligned Cabinet Door Hinge or Uneven Shadow Gap',
    tolerance: 'Consistent uniform gap ≤2–3mm between adjacent cabinet doors; flush vertical/horizontal plane with smooth soft-close operation.',
    liabilityDefault: 'Contractor Rework',
    estCostSgd: [150, 320],
    severity: 'MAJOR',
    description:
      'Kitchen or wardrobe laminate cabinet door hanging crooked by 5–10mm with uneven vertical gap, rubbing latch, or loose concealed hinge.',
    rectificationMethod:
      'Tighten hinge mounting plate, adjust 3-way concealed cup hinge cams (height, side, depth) so top edge and vertical gap read uniform 2mm across doors.',
  },
  {
    code: 'CONQUAS §4.3.2 — Under-Sink Kickboard Water Damage',
    category: 'Doors, Windows & Joinery',
    title: 'Water-Stained, Swollen, or Delaminated Cabinet Kickboard',
    tolerance: 'Zero moisture swelling, laminate edge peeling, mould staining, or messy silicone smears on joinery and baseboards.',
    liabilityDefault: 'Landlord Wear & Tear',
    estCostSgd: [280, 620],
    severity: 'MAJOR',
    description:
      'Brownish damp seepage mark, swollen particleboard/plywood, or peeling laminate along kitchen sink toe-kick baseboard sounding dull/hollow on tap.',
    rectificationMethod:
      'Check and tighten under-sink P-trap/supply valve leak first, replace swollen kickboard section with waterproof PVC/compact laminate board, seal neatly with clear sanitary silicone.',
  },
  {
    code: 'CONQUAS §4.3.3 — Main / Bedroom Door Alignment & Gap',
    category: 'Doors, Windows & Joinery',
    title: 'Excessive Door Frame Gap or Warped Timber Leaf',
    tolerance: 'Consistent gap around door leaf ≤3mm at top/sides and ≤5–8mm at bottom; zero warpage or lock strike misalignment.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [300, 650],
    severity: 'MAJOR',
    description:
      'Door rubs against frame, fails to latch cleanly, or displays uneven light gap along top/hinge rail.',
    rectificationMethod:
      'Re-hang hinges with packers or replace warped leaf, re-align strike plate so latch engages smoothly without rattle.',
  },
  {
    code: 'CONQUAS §4.3.4 — Aluminium Window Sealant & Gasket',
    category: 'Doors, Windows & Joinery',
    title: 'Gapped Window Weather Sealant or Misaligned Casement',
    tolerance: 'Continuous watertight perimeter silicone bead; smooth casement locking with airtight rubber gasket compression.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [250, 520],
    severity: 'MAJOR',
    description:
      'Split silicone caulk around aluminium window frame, water-ingress track marks, or stiff casement friction stay.',
    rectificationMethod:
      'Strip split caulk, clean aluminium and plaster reveal, tool continuous weatherproof neutral-cure silicone bead, adjust friction stay.',
  },
  {
    code: 'CONQUAS §4.4.1 — Ceiling Seepage & Hairline Joint Crack',
    category: 'Ceiling & Overhead Works',
    title: 'Ceiling Slab Water Stain or Skim-Coat Joint Crack',
    tolerance: 'Zero water staining, spalling concrete, or visible prefab slab joint cracks on ceiling soffit.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [450, 1200],
    severity: 'CRITICAL',
    description:
      'Yellowish damp ring or linear hairline crack along ceiling slab joint indicating upper-unit waterproofing seepage or thermal movement.',
    rectificationMethod:
      'Coordinate upper-unit waterproofing check via BSC/MCST, dry soffit, treat stain with oil-based stain blocker, mesh-tape and repaint ceiling.',
  },
  {
    code: 'CONQUAS §4.5.1 — Plumbing Trap Leak & Silicone Seal',
    category: 'Plumbing & Sanitary',
    title: 'Under-Sink Trap Drip or Split Sanitary Silicone',
    tolerance: 'Zero pipe joint seepage under full-basin discharge test; neat continuous mould-resistant sanitary silicone seal.',
    liabilityDefault: 'Contractor Rework',
    estCostSgd: [140, 320],
    severity: 'MAJOR',
    description:
      'Slow condensation/drip at basin bottle trap or cracked blackening silicone bead along countertop backsplash.',
    rectificationMethod:
      'Replace compression washer on bottle trap, pressure-test drain under full load, strip and re-bead anti-fungal neutral silicone.',
  },
  {
    code: 'CONQUAS §4.5.2 — Chipped Sanitary Ware / Basin',
    category: 'Plumbing & Sanitary',
    title: 'Chipped Vitreous China Basin, WC, or Scratched Mixer',
    tolerance: 'Zero chips, hairline glaze cracks, or deep scratches on ceramic basins, WC bowls, and chrome fittings.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [320, 780],
    severity: 'MAJOR',
    description:
      'Surface glaze chip or hairline crack on bathroom sink/WC or scratched chrome tap aerator.',
    rectificationMethod:
      'Replace damaged sanitary unit before handover sign-off; cosmetic epoxy touch-up is non-compliant for new BTO/TOP units.',
  },
  {
    code: 'CONQUAS §4.6.1 — Electrical Socket Levelness & Flushness',
    category: 'M&E & Fixtures',
    title: 'Crooked Power Socket Faceplate or Wall Gap',
    tolerance: 'All electrical switches and sockets aligned level within 1mm, flush against finished wall with zero gap.',
    liabilityDefault: 'Contractor Rework',
    estCostSgd: [90, 200],
    severity: 'MINOR',
    description:
      'Electrical power outlet faceplate visibly tilted, recessed unevenly, or showing raw plaster gap around trim.',
    rectificationMethod:
      'Isolate circuit breaker, level flush mounting box, skim-patch perimeter edge, and re-seat faceplate plumb.',
  },
  {
    code: 'CONQUAS §4.7.1 — Vinyl / Timber Parquet Hollowness & Cupping',
    category: 'Flooring & Tiling',
    title: 'Lifted Timber Parquet Strip or Spongy Vinyl Joint',
    tolerance: 'Zero loose/hollow parquet strips, edge cupping, or gapping >0.5mm between planks.',
    liabilityDefault: 'HDB BSC / Developer DLP',
    estCostSgd: [380, 900],
    severity: 'MAJOR',
    description:
      'Creaking, lifted, or moisture-cupped bedroom timber strip or clicking vinyl floor plank.',
    rectificationMethod:
      'Lift affected strips, check subfloor moisture & levelness, re-bond with elastomeric timber adhesive, sand and re-varnish.',
  },
  {
    code: 'CONQUAS §4.7.2 — Skirting Board Gap & Mitre Split',
    category: 'Flooring & Tiling',
    title: 'Open Gap Along Wall Skirting or Split Corner Mitre',
    tolerance: 'Tight continuous joint along floor and wall (≤1mm gap) with clean closed 45° corner mitres.',
    liabilityDefault: 'Contractor Rework',
    estCostSgd: [160, 340],
    severity: 'MINOR',
    description:
      'Visible gap between white floor skirting board and uneven wall or separated corner joint.',
    rectificationMethod:
      'Re-pin skirting tight to wall, fill hairline top seam with paintable acrylic gap filler, and finish neatly.',
  },
];

interface CachedVectorIndex {
  model: string;
  dim: number;
  entries: Array<{ code: string; vector: number[] }>;
}

const CACHE_PATH = path.resolve(process.cwd(), 'data/conquas-embeddings.json');
let memoryVectors: Map<string, Float32Array> | null = null;
let initPromise: Promise<Map<string, Float32Array>> | null = null;

function normalizeVec(arr: number[]): Float32Array {
  const out = new Float32Array(arr.length);
  let normSq = 0;
  for (let i = 0; i < arr.length; i++) normSq += arr[i] * arr[i];
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] / norm;
  return out;
}

function dot(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < len; i++) s += a[i] * b[i];
  return s;
}

function clauseEmbeddingText(c: ConquasClause): string {
  return `${c.code} | ${c.category} | ${c.title}. ${c.description} Tolerance: ${c.tolerance}`;
}

export async function ensureConquasIndex(): Promise<Map<string, Float32Array>> {
  if (memoryVectors) return memoryVectors;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // Load disk cache if complete
    if (fs.existsSync(CACHE_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')) as CachedVectorIndex;
        if (parsed.model === 'gemini-embedding-2' && parsed.entries.length === CONQUAS_TAXONOMY.length) {
          const map = new Map<string, Float32Array>();
          for (const e of parsed.entries) {
            map.set(e.code, normalizeVec(e.vector));
          }
          memoryVectors = map;
          return map;
        }
      } catch {
        // rebuild below
      }
    }

    // Build real 3072-dim vectors via gemini-embedding-2 (batched 6 at a time)
    const entries: Array<{ code: string; vector: number[] }> = [];
    const map = new Map<string, Float32Array>();
    const batchSize = 6;

    for (let i = 0; i < CONQUAS_TAXONOMY.length; i += batchSize) {
      const slice = CONQUAS_TAXONOMY.slice(i, i + batchSize);
      const results = await Promise.all(
        slice.map(async (clause) => {
          const { values } = await embedContent([{ text: clauseEmbeddingText(clause) }], 'gemini-embedding-2');
          return { code: clause.code, vector: values };
        })
      );
      for (const r of results) {
        entries.push(r);
        map.set(r.code, normalizeVec(r.vector));
      }
    }

    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    fs.writeFileSync(
      CACHE_PATH,
      JSON.stringify({ model: 'gemini-embedding-2', dim: entries[0]?.vector.length ?? 3072, entries })
    );
    memoryVectors = map;
    return map;
  })();

  return initPromise;
}

/**
 * Multimodal Crop + Acoustic Description -> gemini-embedding-2 (3072-dim) -> <2ms Cosine Retrieval
 */
export async function matchConquasMultimodal(params: {
  croppedDefectJpegBase64?: string;
  defectSummary: string;
  acousticNote?: string;
  topK?: number;
}): Promise<{ matches: ConquasMatch[]; latencyMs: number; embeddingDim: number }> {
  const index = await ensureConquasIndex();
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
  if (params.croppedDefectJpegBase64) {
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: params.croppedDefectJpegBase64,
      },
    });
  }
  const textQuery = [params.defectSummary, params.acousticNote].filter(Boolean).join(' — ');
  parts.push({ text: textQuery });

  const { values, latencyMs } = await embedContent(parts, 'gemini-embedding-2');
  const queryVec = normalizeVec(values);

  const scored: ConquasMatch[] = CONQUAS_TAXONOMY.map((clause) => {
    const vec = index.get(clause.code);
    const sim = vec ? dot(queryVec, vec) : 0;
    return {
      clause,
      similarity: Number(Math.max(0, Math.min(1, sim)).toFixed(4)),
    };
  }).sort((a, b) => b.similarity - a.similarity);

  return {
    matches: scored.slice(0, params.topK ?? 3),
    latencyMs,
    embeddingDim: values.length,
  };
}
