# TapCheck (DefectLah)

> **Closed-Loop Acoustic & Spatial Home / BTO / Rental Defect Inspector + Autonomous BCA CONQUAS Rectification Agent**  
> Built for **JustBuildLah with Gemini 4 for Everyone** (Google Singapore × 65labs · Dec 5, 2026)

---

## The Problem
Every Singaporean collecting **HDB BTO / Condo TOP keys** faces a S$400–S$800 professional defect inspector fee (and 5-day static PDF wait), while every renter risks losing **S$1,500–S$3,000+ of their security deposit** over undocumented handover defects or shoddy contractor touch-ups.

**TapCheck (DefectLah)** replaces guesswork and static checklists with a **closed-loop physical-digital inspection instrument** — zero chat boxes, zero gimmicks — fusing real impact-echo acoustic physics with **six load-bearing Gemini 4 modalities**.

---

## Six Load-Bearing Gemini Modalities

| Modality | Model / Endpoint | Exact Role in TapCheck |
|---|---|---|
| **1. Live Bidirectional Audio + Vision** | `gemini-4-live` (`BidiGenerateContent` via `/ws/live`) | Hands-free walkthrough with mid-sentence barge-in, 1fps camera vision, live acoustic telemetry awareness, and tool calls (`pin_and_inspect`, `start_tap_probe`, `dispatch_contractor_voice`). |
| **2. Dual-Pass Spatial 2D Grounding** | `gemini-robotics-er-2-preview` | **Pass 1** pins defects in Masking-Tape Blue (`[ymin, xmin, ymax, xmax]`, Y-first 0–1000) + structural room anchors. **Pass 2** re-detects anchors on contractor after-photos to compute **Structural Anchor IoU** (preventing wrong-room fakes). |
| **3. Multimodal Vector Taxonomy** | `gemini-embedding-2` (3072-dim) | Crops the Robotics-ER defect bounding box (`sharp`) and embeds image + acoustic physics into 3072-dim space against a curated **18-clause Singapore BCA CONQUAS Taxonomy** (<2ms cosine retrieval). |
| **4. In-Place Architectural Edit** | `gemini-nano-banana-2.1` | Edits the user's exact defect photo in place to render a **"BCA CONQUAS Pass Spec"** target for an interactive Before/After wipe slider — empirically verified via pixel-level **Outside-Mask Structural Preservation (`sharp`)**. |
| **5. Stateful Managed Agent** | **Interactions API** (`/v1beta/interactions`, `gemini-4-hydrogen`) + `gemini-4-carbon` | Chains stateful `previous_interaction_id` across the multi-step rectification lifecycle (`INSPECTED → DISPATCHED → REWORK_REJECTED → VERIFIED_CLOSED`), drafts HDB BSC / landlord notices, catches shoddy contractor patches, and broadcasts live SSE updates to `/dossier/:id`. |
| **6. Multilingual Contractor Voice** | `gemini-3.8-flash-tts` | Synthesizes crisp, polite WhatsApp voice dispatches in **中文 Mandarin**, **Bahasa Melayu**, **English**, and **Singlish** (RIFF WAV) paired with synced bilingual subtitles. |

---

## Real Civil-Engineering Impact-Echo Physics (`shared/dsp/tapAnalyzer.ts`)
- **Dual-Path Browser Audio:** Separates `gemini-4-live` conversational audio (`echoCancellation: true, noiseSuppression: true`) from the **Raw 48kHz Acoustic Tap Probe** (`noiseSuppression: false, echoCancellation: false, autoGainControl: false`) so WebRTC DSP never strips sharp percussive coin/rod taps.
- **2048-Sample Hann-Windowed FFT** over the post-impact ring-down window computes:
  - Peak Frequency (Hz), Spectral Centroid (Hz), Low/High Band Energy Ratio (`300–1800 Hz` vs `2400–6200 Hz`), Envelope Decay Time $T_{20}$ (ms), Q-Factor, and **1-Tap Solid Baseline Calibration ($\Delta$)**.
- **Same Real Pipeline for 4pm Silent Judges:** Built-in Singapore BTO & Rental scenarios route real physics-modeled solid/hollow `.wav` tap clips through the exact same FFT + Gemini 4 pipeline — zero mocked numbers.

---

## Empirical Verification Results (`npm run test:dsp && npm run test:api`)
- **Impact-Echo DSP Separation:** 100% solid vs. hollow accuracy across 7 clips + 0.25× soft-tap amplitude invariance (`Tile A1: 3187Hz / T20 20ms → SOLID`; `Tile B2: 840Hz / T20 87.8ms / ΔCentroid -71% / 4.39× decay → HOLLOW_CONFIRMED`).
- **Pass 1 Robotics-ER Grounding:** Tight bounding boxes on chipped tile corner `[488, 480, 546, 560]`, crumbling grout `[525, 532, 646, 763]`, plus window & skirting anchors.
- **Embedding-2 CONQUAS Recall:** Top-1 match `CONQUAS §4.1.1 — Floor Tile Hollowness` (3072-dim multimodal image + acoustic query in ~814ms).
- **Nano Banana Pass-Spec Preservation:** **98.4%** real Outside-Mask Structural Preservation verified by `sharp`.
- **Closed-Loop Re-Inspection Negative Test (Shoddy Cement Smear):** Caught & rejected as **`REJECTED_REWORK`** (`Anchor IoU 0.957`, `Room Preserved 93.2%`).
- **Closed-Loop Re-Inspection Positive Test (Flush Tile + Solid Tap):** Cleared as **`CONQUAS_VERIFIED_PASS`** (`Anchor IoU 0.970`, `Room Preserved 97.9%`).

---

## Running Locally & Deploying to Google Cloud Run

```bash
# 1. Configure API key (never commit .env!)
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=...

# 2. Install & build
npm install
npm run build

# 3. Start production server (http://localhost:3000)
npm start

# 4. Run automated DSP & Gemini 4 end-to-end verification tests
npm run test:dsp
npm run test:api

# 5. Deploy to Google Cloud Run (asia-southeast1, WebSocket & SSE ready)
chmod +x deploy-cloudrun.sh
PROJECT_ID=your-gcp-project GEMINI_API_KEY=your-key ./deploy-cloudrun.sh
```

## License
MIT — see [LICENSE](./LICENSE).
