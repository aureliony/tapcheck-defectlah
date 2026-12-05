export type DefectSeverity = 'CRITICAL' | 'MAJOR' | 'MINOR' | 'PASS';

export type DefectStatus =
  | 'INSPECTED'
  | 'DISPATCHED'
  | 'REWORK_REJECTED'
  | 'VERIFIED_CLOSED';

export type AcousticVerdict = 'SOLID' | 'SUSPECT' | 'HOLLOW_CONFIRMED';

export interface AcousticBaseline {
  peakFreqHz: number;
  spectralCentroidHz: number;
  hollowBandRatio: number;
  decayMs: number;
  qFactor: number;
  calibratedAt: string;
}

export interface AcousticTelemetry {
  peakFreqHz: number;
  spectralCentroidHz: number;
  hollowBandRatio: number;
  decayMs: number;
  qFactor: number;
  peakRmsDb: number;
  hollownessIndex: number; // 0.0 (solid) to 1.0 (hollow)
  verdict: AcousticVerdict;
  calibrated: boolean;
  deltaCentroidPct?: number; // negative means lower frequency than solid baseline
  deltaDecayRatio?: number;  // >1.0 means rings longer than solid baseline
  spectrumBins: number[];    // 48 normalized bins (0..1) from 200Hz..6500Hz for oscilloscope display
  waveformPreview: number[]; // 80 normalized samples (-1..1) of the 60ms impulse window
  sampleRate: number;
  source: 'live_mic' | 'sample_probe';
  label?: string;
}

export interface SpatialBox {
  id: string;
  label: string;
  kind: 'defect' | 'anchor';
  // Normalized 0..1000 in Gemini Robotics-ER Y-first convention
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  pinY: number;
  pinX: number;
  confidence?: number;
  severity?: DefectSeverity;
  note?: string;
}

export interface ConquasClause {
  code: string;
  category: string;
  title: string;
  tolerance: string;
  liabilityDefault: 'HDB BSC / Developer DLP' | 'Landlord Wear & Tear' | 'Contractor Rework';
  estCostSgd: [number, number];
  severity: DefectSeverity;
  description: string;
  rectificationMethod: string;
}

export interface ConquasMatch {
  clause: ConquasClause;
  similarity: number; // cosine similarity 0..1
}

export interface DispatchAudio {
  language: 'zh' | 'ms' | 'en' | 'sg';
  languageLabel: string;
  scriptNative: string;
  scriptEnglish: string;
  audioUrl: string;
  generatedMs: number;
}

export interface VerificationResult {
  verdict: 'CONQUAS_VERIFIED_PASS' | 'REJECTED_REWORK';
  structuralAnchorIoU: number;
  outsideMaskPreservationPct: number;
  defectCleared: boolean;
  acousticVerified?: boolean;
  summary: string;
  findings: string[];
  afterImageUrl: string;
  afterBoxes: SpatialBox[];
  interactionId?: string;
  verifiedAt: string;
  latencyMs: number;
}

export interface TelemetryEvent {
  stage: string;
  model: string;
  latencyMs: number;
  status: 'ok' | 'warn' | 'fallback';
  metric: string;
}

export interface DefectRecord {
  id: string;
  dossierId: string;
  code: string; // e.g. "#01"
  title: string;
  roomZone: string;
  status: DefectStatus;
  severity: DefectSeverity;
  imageUrl: string;
  passSpecImageUrl?: string;
  outsideMaskPreservationPct?: number;
  boxes: SpatialBox[];
  acoustic?: AcousticTelemetry;
  conquasMatches: ConquasMatch[];
  agentAnalysis: {
    clauseCited: string;
    toleranceRule: string;
    liability: string;
    estCostSgd: string;
    disputeNotice: string;
    recommendedAction: string;
    interactionId?: string;
  };
  dispatches: Partial<Record<'zh' | 'ms' | 'en' | 'sg', DispatchAudio>>;
  reverificationHistory: VerificationResult[];
  telemetry: TelemetryEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface Dossier {
  id: string;
  unitLabel: string;
  propertyType: 'HDB BTO Key Collection' | 'Condo TOP' | 'Rental Handover';
  inspectorMode: string;
  interactionChain: string[];
  defects: DefectRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface DemoTileHotspot {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  expectedKind: 'solid' | 'hollow';
  audioUrl: string;
  description: string;
}

export interface DemoScenario {
  id: string;
  shortLabel: string;
  unitLabel: string;
  propertyType: 'HDB BTO Key Collection' | 'Condo TOP' | 'Rental Handover';
  roomZone: string;
  headline: string;
  subtitle: string;
  imageUrl: string;
  precomputedPassSpecUrl?: string;
  shoddyFixImageUrl: string;
  shoddyFixLabel: string;
  properFixImageUrl: string;
  properFixLabel: string;
  hotspots: DemoTileHotspot[];
  hint: string;
}
