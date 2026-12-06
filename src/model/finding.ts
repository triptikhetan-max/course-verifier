import { z } from "zod";
import { CHECK_IDS } from "./checks.js";
import { SourceRefSchema } from "./schema.js";

export const SeveritySchema = z.enum(["blocking", "advisory"]);
export const ConfidenceSchema = z.enum(["high", "low"]);

export const EvidenceSchema = z.object({
  sourceRef: SourceRefSchema,
  quote: z.string(),
});

export const FindingSchema = z.object({
  checkId: z.enum(CHECK_IDS),
  severity: SeveritySchema,
  confidence: ConfidenceSchema,
  lessonId: z.string().optional(),
  itemId: z.string().optional(),
  message: z.string(),
  evidence: z.array(EvidenceSchema),
});

export type Severity = z.infer<typeof SeveritySchema>;
export type Confidence = z.infer<typeof ConfidenceSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type Finding = z.infer<typeof FindingSchema>;
