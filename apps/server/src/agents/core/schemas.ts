import { z } from 'zod';

export const decisionTaskSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['script', 'director', 'storyboard', 'asset']),
  description: z.string().min(1),
  params: z.record(z.string(), z.unknown()),
});

export const decisionResultSchema = z.object({
  intent: z.string().min(1),
  confidence: z.number().min(0).max(1),
  tasks: z.array(decisionTaskSchema),
  needsClarification: z.boolean(),
  clarificationQuestion: z.string().nullable(),
});

export const supervisionIssueSchema = z.object({
  severity: z.enum(['error', 'warning', 'info']),
  location: z.string().min(1),
  description: z.string().min(1),
  suggestion: z.string().min(1),
});

const supervisionCheckSchema = z.object({
  passed: z.boolean(),
  notes: z.string(),
});

export const supervisionResultSchema = z.object({
  // `reject` is retained as an input compatibility alias for historical skills.
  verdict: z.preprocess(
    (value) => value === 'reject' ? 'manual_review' : value,
    z.enum(['pass', 'revise', 'manual_review', 'technical_failure']),
  ),
  score: z.number().min(0).max(100),
  checks: z.object({
    format: supervisionCheckSchema,
    consistency: supervisionCheckSchema,
    quality: supervisionCheckSchema,
    executability: supervisionCheckSchema,
  }),
  issues: z.array(supervisionIssueSchema),
  summary: z.string(),
});

export type DecisionTask = z.infer<typeof decisionTaskSchema>;
export type DecisionResult = z.infer<typeof decisionResultSchema>;
export type SupervisionIssue = z.infer<typeof supervisionIssueSchema>;
export type SupervisionCheckResult = z.infer<typeof supervisionCheckSchema>;
export type SupervisionResult = z.infer<typeof supervisionResultSchema>;

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '<root>';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

export function parseDecisionResult(value: unknown): DecisionResult {
  const parsed = decisionResultSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`Decision agent output failed schema validation: ${formatIssues(parsed.error)}`);
  }
  return parsed.data;
}

export function parseSupervisionResult(value: unknown): SupervisionResult {
  const parsed = supervisionResultSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`Supervision agent output failed schema validation: ${formatIssues(parsed.error)}`);
  }
  return parsed.data;
}
