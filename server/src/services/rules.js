// RULE ENGINE: các hàm thuần (pure), không gọi AI, không gọi database.
// Mỗi hàm trả về cả "trace" (những quy tắc đã khớp) để người dùng thấy vì sao có kết quả đó.
import { foldVietnamese } from '../utils/text.js';

// ---------- An toàn: dò cụm từ về ý nghĩ làm hại bản thân ----------
export function detectCrisis(text, safety) {
  const folded = foldVietnamese(text);
  if (!folded) return false;
  return safety.keywords.some((k) => folded.includes(k));
}

// ---------- Phản hồi check-in ----------
function ruleMatches(when, input, negativeSet) {
  if (when.minIntensity != null && input.intensity < when.minIntensity) return false;
  if (when.maxIntensity != null && input.intensity > when.maxIntensity) return false;
  if (when.emotionsIn && !when.emotionsIn.includes(input.emotion)) return false;
  if (when.causesIn && !when.causesIn.includes(input.cause)) return false;
  if (when.aiUrge != null && input.aiUrge !== when.aiUrge) return false;
  void negativeSet;
  return true;
}

export function checkinFeedback(content, input) {
  const { checkin } = content;
  const matched = checkin.rules.filter((r) => ruleMatches(r.when, input));
  // Tối đa 3 thông điệp, ưu tiên theo thứ tự trong file (quy tắc nền luôn đứng đầu).
  const messages = matched.slice(0, 4).map((r) => r.message);
  const next = [...new Set(matched.flatMap((r) => r.next))];
  return {
    headline: checkin.headlines[input.emotion],
    messages,
    next,
    trace: matched.map((r) => r.id),
  };
}

// ---------- Kiểm tra trước khi hỏi AI (đèn giao thông) ----------
const SEVERITY = { green: 0, yellow: 1, red: 2 };

export function decideTrafficLight(content, input) {
  const { decision } = content;
  const purpose = decision.purposes.find((p) => p.key === input.purpose);
  const trace = [{ id: `purpose:${purpose.key}`, light: purpose.light, reason: `Mục đích "${purpose.label}" có đèn gốc là ${purpose.light}.` }];
  let light = purpose.light;

  for (const esc of decision.escalations) {
    const w = esc.when;
    if (w.purposeIn && !w.purposeIn.includes(purpose.key)) continue;
    if (w.baseIn && !w.baseIn.includes(purpose.light)) continue;
    const answersOk = Object.entries(w.answers ?? {}).every(([k, v]) => Boolean(input.answers?.[k]) === v);
    if (!answersOk) continue;
    if (SEVERITY[esc.set] > SEVERITY[light]) light = esc.set;
    trace.push({ id: esc.id, light: esc.set, reason: esc.reason });
  }

  const advice = decision.purposeAdvice[purpose.key];
  const base = decision.results[light];
  return {
    light,
    title: base.title,
    why: [...base.why, ...trace.slice(1).map((t) => t.reason)],
    doInstead: [...advice.doInstead, ...base.doInstead],
    template: light === 'red' ? '' : advice.template,
    trace,
  };
}
