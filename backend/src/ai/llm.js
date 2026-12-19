// LLM Gateway: bộ chuyển đổi tới Claude (Anthropic SDK) hoặc API tương thích OpenAI (Chat Completions).
// Khóa API chỉ nằm ở server. Cấu hình: AI_PROVIDER (anthropic | openai), AI_MODEL, AI_API_KEY, AI_BASE_URL.
// Toàn bộ phần còn lại của hệ thống làm việc với định dạng khối kiểu Anthropic; provider openai được
// chuyển đổi hai chiều ở đây (xem toOpenAI / fromOpenAI) nên Tool Registry, Guard và lịch sử không đổi.
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';

let client = null;
export function llmAvailable() {
  if (config.ai.provider === 'openai') return Boolean(config.ai.apiKey || config.ai.baseUrl !== 'https://api.openai.com/v1');
  if (config.ai.provider !== 'anthropic') return false;
  if (!client) {
    try {
      client = new Anthropic({ ...(config.ai.apiKey && { apiKey: config.ai.apiKey }), maxRetries: 2, timeout: config.ai.turnTimeoutMs });
    } catch (e) {
      console.error('[AI] Không khởi tạo được Anthropic client:', e.message);
      return false;
    }
  }
  return true;
}

const stripThinking = (messages) =>
  messages.map((m) =>
    m.role === 'assistant' && Array.isArray(m.content)
      ? { ...m, content: m.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking') }
      : m,
  );

/**
 * Gọi Claude một lượt (stream để chuyển text dần cho SSE), trả về Message hoàn chỉnh.
 * - Không gửi tham số thinking: Claude Opus 5.5 luôn dùng adaptive thinking; độ sâu chỉnh bằng effort.
 * - fallbacks: "default" - nếu mô hình từ chối vì chính sách, API tự chạy lại trên mô hình dự phòng.
 * - Lịch sử chỉ được nối thêm (append-only) nên khối thinking cũ vẫn hợp lệ; nếu API vẫn báo khối
 *   thinking không khớp (400), loại bỏ toàn bộ khối thinking và thử lại một lần.
 */
async function callClaude({ system, tools, messages, toolChoice, onText, signal }) {
  const run = async (msgs) => {
    const stream = client.beta.messages.stream(
      {
        model: config.ai.model,
        max_tokens: 16000,
        system,
        tools,
        messages: msgs,
        ...(toolChoice && { tool_choice: toolChoice }),
        output_config: { effort: config.ai.effort },
        cache_control: { type: 'ephemeral' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal },
    );
    if (onText) stream.on('text', (delta) => onText(delta));
    return stream.finalMessage();
  };
  try {
    return await run(messages);
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError && /thinking/i.test(e.message)) {
      console.warn('[AI] Khối thinking không còn hợp lệ, gửi lại không kèm thinking:', e.message);
      return run(stripThinking(messages));
    }
    throw e;
  }
}

// ======================= Provider tương thích OpenAI =======================
export class OpenAIError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'OpenAIError';
    this.status = status;
  }
}

const dataUrl = (b) => `data:${b.source.media_type};base64,${b.source.data}`;
const asText = (c) => (typeof c === 'string' ? c : (c ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('\n'));

/** messages kiểu Anthropic -> messages của Chat Completions. */
export function toOpenAI(system, messages) {
  const out = [];
  if (system) out.push({ role: 'system', content: system });
  for (const m of messages) {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    if (m.role === 'assistant') {
      const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const calls = blocks.filter((b) => b.type === 'tool_use').map((b) => ({
        id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
      }));
      if (!text && !calls.length) continue;
      out.push({ role: 'assistant', content: text || null, ...(calls.length && { tool_calls: calls }) });
      continue;
    }
    // user: tool_result phải thành message role "tool" đứng ngay sau assistant; ảnh trong kết quả công cụ
    // (OpenAI không cho) được chuyển sang một message user ngay sau đó.
    const extraImages = [];
    for (const b of blocks.filter((x) => x.type === 'tool_result')) {
      const imgs = Array.isArray(b.content) ? b.content.filter((c) => c.type === 'image') : [];
      imgs.forEach((i) => extraImages.push({ type: 'image_url', image_url: { url: dataUrl(i) } }));
      out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: (b.is_error ? '[LỖI] ' : '') + (asText(b.content) || '(không có nội dung)') });
    }
    const parts = blocks.filter((b) => b.type === 'text' || b.type === 'image').map((b) =>
      b.type === 'text' ? { type: 'text', text: b.text } : { type: 'image_url', image_url: { url: dataUrl(b) } });
    const all = [...extraImages, ...parts];
    if (all.length) out.push({ role: 'user', content: all.every((p) => p.type === 'text') ? all.map((p) => p.text).join('\n') : all });
  }
  return out;
}

function parseArgs(raw) {
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return { __invalid_json: raw }; }
}

async function callOpenAI({ system, tools, messages, toolChoice, onText, signal }) {
  const body = {
    model: config.ai.model,
    messages: toOpenAI(system, messages),
    stream: true,
    stream_options: { include_usage: true },
    ...(tools?.length && {
      tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })),
      tool_choice: toolChoice?.type === 'none' ? 'none' : 'auto',
    }),
  };
  const res = await fetch(`${config.ai.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(config.ai.apiKey && { Authorization: `Bearer ${config.ai.apiKey}` }) },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new OpenAIError(res.status, `OpenAI API ${res.status}: ${t.slice(0, 300)}`);
  }

  let text = '', finish = null, usage = null, refusal = '';
  const calls = new Map(); // index -> {id, name, args}
  const decoder = new TextDecoder();
  let buf = '';
  const handle = (line) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let j;
    try { j = JSON.parse(data); } catch { return; }
    if (j.error) throw new OpenAIError(j.error.code ?? 500, `OpenAI API: ${j.error.message ?? 'lỗi'}`);
    if (j.usage) usage = j.usage;
    const ch = j.choices?.[0];
    if (!ch) return;
    const d = ch.delta ?? {};
    if (d.content) { text += d.content; onText?.(d.content); }
    if (d.refusal) refusal += d.refusal;
    for (const tc of d.tool_calls ?? []) {
      const c = calls.get(tc.index ?? 0) ?? { id: '', name: '', args: '' };
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.args += tc.function.arguments;
      calls.set(tc.index ?? 0, c);
    }
    if (ch.finish_reason) finish = ch.finish_reason;
  };
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      handle(buf.slice(0, i).trim());
      buf = buf.slice(i + 1);
    }
  }
  if (buf.trim()) handle(buf.trim());

  const content = [];
  if (text) content.push({ type: 'text', text });
  let n = 0;
  for (const c of [...calls.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])) {
    if (!c.name) continue;
    content.push({ type: 'tool_use', id: c.id || `call_${Date.now()}_${n++}`, name: c.name, input: parseArgs(c.args) });
  }
  const hasTools = content.some((b) => b.type === 'tool_use');
  if (!content.length && refusal) content.push({ type: 'text', text: refusal });
  return {
    role: 'assistant',
    content,
    stop_reason: refusal && !hasTools ? 'refusal' : hasTools ? 'tool_use' : finish === 'length' ? 'max_tokens' : 'end_turn',
    usage: { input_tokens: usage?.prompt_tokens ?? 0, output_tokens: usage?.completion_tokens ?? 0 },
  };
}

/** Gọi mô hình một lượt theo provider đã cấu hình; luôn trả Message kiểu Anthropic. */
export const callLLM = (args) => (config.ai.provider === 'openai' ? callOpenAI(args) : callClaude(args));

/** Lỗi tạm thời của nhà cung cấp -> mã 00413. */
export const isProviderError = (e) =>
  e instanceof OpenAIError || e?.cause?.code === 'ECONNREFUSED' || e?.cause?.code === 'ENOTFOUND' ||
  (e instanceof Anthropic.APIError && !(e instanceof Anthropic.APIUserAbortError));
export const isAbort = (e) => e instanceof Anthropic.APIUserAbortError || e?.name === 'AbortError';
