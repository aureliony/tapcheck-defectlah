import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuid } from 'uuid';
import type { SpatialBox } from '../../shared/types.js';
import { generateContent } from './client.js';
import { computeOutsideMaskPreservation } from './robotics.js';

const GENERATED_DIR = path.resolve(process.cwd(), 'public/assets/generated');
fs.mkdirSync(GENERATED_DIR, { recursive: true });

/**
 * Generates an in-place "BCA CONQUAS Pass Spec" architectural rectification target
 * using gemini-nano-banana-2.1, then verifies geometry preservation outside the defect mask.
 */
export async function generateConquasPassSpec(params: {
  beforeBuffer: Buffer;
  mimeType?: string;
  defectTitle: string;
  rectificationMethod: string;
  boxes: SpatialBox[];
}): Promise<{
  passSpecImageUrl: string;
  passSpecBuffer: Buffer;
  outsideMaskPreservationPct: number;
  latencyMs: number;
}> {
  const prompt = `Edit ONLY the defective area (${params.defectTitle}) in this exact architectural photograph so it meets Singapore BCA CONQUAS pass tolerances:
${params.rectificationMethod}

STRICT PRESERVATION CONSTRAINTS:
- Keep the exact camera perspective, lighting, colour temperature, shadows, adjacent undamaged tiles/walls/cabinets, skirting boards, window frames, and electrical fixtures 100% IDENTICAL.
- Do NOT crop, zoom, restyle the room, or alter unaffected regions.
- Output a crisp, photorealistic inspection photo showing the cleanly rectified CONQUAS-compliant finish with zero text or annotations.`;

  const { data, latencyMs } = await generateContent(
    'gemini-nano-banana-2.1',
    {
      contents: [
        {
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType ?? 'image/jpeg',
                data: params.beforeBuffer.toString('base64'),
              },
            },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE', 'TEXT'],
      },
    },
    65000
  );

  const imgPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!imgPart?.inlineData?.data) {
    throw new Error('gemini-nano-banana-2.1 did not return an image part');
  }

  const passSpecBuffer = Buffer.from(imgPart.inlineData.data, 'base64');
  const filename = `pass-spec-${uuid().slice(0, 8)}.jpg`;
  fs.writeFileSync(path.join(GENERATED_DIR, filename), passSpecBuffer);

  const outsideMaskPreservationPct = await computeOutsideMaskPreservation(
    params.beforeBuffer,
    passSpecBuffer,
    params.boxes
  );

  return {
    passSpecImageUrl: `/assets/generated/${filename}`,
    passSpecBuffer,
    outsideMaskPreservationPct,
    latencyMs,
  };
}
