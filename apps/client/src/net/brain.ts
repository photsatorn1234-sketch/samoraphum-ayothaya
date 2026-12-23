/** เรียกโมเดลภาษาหนึ่งครั้งต่อหนึ่งการประชุมของอาณาจักรหนึ่ง โหลดไฟล์นี้เฉพาะเมื่อผู้เล่นใส่คีย์ */
import Anthropic from '@anthropic-ai/sdk';
import { COUNCIL_RULES, decisionJsonSchema, decisionSchema, type Decision } from 'shared';
import { BRAIN_MODELS, type BrainConfig, type BrainProblem } from './brain-config.ts';

/** cost: เงินที่ใช้ไปแล้วแม้คำตอบจะใช้ไม่ได้ */
export class BrainError extends Error { constructor(public problem: BrainProblem, public cost = 0) { super(problem); } }
const problemOf = (e: unknown): BrainProblem =>
  e instanceof Anthropic.AuthenticationError ? 'key'
  : e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError ? 'access'
  : e instanceof Anthropic.APIConnectionError ? 'network'
  : e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError ? 'busy'
  : e instanceof Anthropic.APIError ? 'request' : 'reply';

export async function askKing(cfg: BrainConfig, persona: string, brief: string, urgent?: string): Promise<{ decision: Decision; cost: number }> {
  const M = BRAIN_MODELS[cfg.model];
  // คีย์เป็นของผู้เล่นเองและอยู่ในเบราว์เซอร์ของเขา จึงเรียกตรงจากเบราว์เซอร์ได้
  const client = new Anthropic({ apiKey: cfg.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90000 });
  let r: Anthropic.Beta.BetaMessage;
  try {
    r = await client.beta.messages.create({
      model: cfg.model, max_tokens: 6000,
      system: [{ type: 'text', text: COUNCIL_RULES }, { type: 'text', text: persona, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `${brief}\n${urgent ?? 'ถึงเวลาประชุมขุนนาง ทบทวนแผนแล้วออกคำสั่ง'}` }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: decisionJsonSchema } },
      ...(M.fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
  } catch (e) { throw new BrainError(problemOf(e)); }
  const u = r.usage, cost = (u.input_tokens * M.in + (u.cache_creation_input_tokens ?? 0) * M.in * 1.25 + (u.cache_read_input_tokens ?? 0) * M.cached + u.output_tokens * M.out) / 1e6;
  const text = r.content.filter((b) => b.type === 'text').at(-1);
  if (r.stop_reason !== 'end_turn' || !text) throw new BrainError('reply', cost);
  try { return { decision: decisionSchema.parse(JSON.parse(text.text)), cost }; } catch { throw new BrainError('reply', cost); }
}
