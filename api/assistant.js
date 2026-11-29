import { clientIp, fail, readBody, sameOrigin, send, str, wrap } from './_lib/http.js';
import { limit } from './_lib/rate.js';
import { netKey } from './_lib/crypto.js';
import { siteId } from './_lib/auth.js';
import { configured } from './_lib/db.js';
import { complete, parseJson } from './_lib/ai.js';
import { stockMap, storeFacts } from './_lib/store.js';
import { productById, sizesFor } from '../js/shared/catalog.js';
import { search } from '../js/jovex/search.js';

/*
 * Shopping assistant. The model only sees facts pulled from the catalog and the
 * store settings, and its answer is checked before it reaches the shopper:
 * unknown product ids are dropped, prices are never taken from the model, and a
 * cart suggestion is only a proposal the shopper has to confirm.
 */
const SYSTEM = (facts, lang) => `You are the shopping assistant of ROOF, a womenswear store in Cairo.
Answer in ${lang === 'ar' ? 'Egyptian Arabic' : 'English'}, warmly and briefly (at most 90 words).
Use ONLY the JSON facts below. Never invent products, prices, colours, sizes, stock, delivery times or policies.
If the facts do not answer the question, say so plainly and offer human help on WhatsApp.
Returns and exchanges are not in the facts: for them, offer the WhatsApp team instead of guessing.
Do not repeat prices in your text; the store shows them next to the products you list.
Reply with a single JSON object and nothing else:
{"reply": string, "products": [product ids, at most 4], "add": {"id": string, "color": string, "size": string} or null, "handoff": boolean}
Only fill "add" when the shopper clearly asked to add a specific piece and gave or confirmed colour and size; the shopper will still confirm it.
Set "handoff" true when the shopper asks for a person, is unhappy, or needs something the facts cannot answer.
FACTS:
${JSON.stringify(facts)}`;

function clean(answer, lang) {
  const ids = [...new Set((Array.isArray(answer?.products) ? answer.products : []).filter((id) => productById(id)?.shots))].slice(0, 4);
  let add = null;
  const a = answer?.add;
  const p = a && productById(a.id);
  if (p?.shots && p.colors.some((c) => c.id === a.color) && sizesFor(p).includes(a.size)) add = { id: p.id, color: a.color, size: a.size };
  const reply = str(answer?.reply, 900) || (lang === 'ar' ? 'مش متأكدة من ده. تحبي أوصّلك بفريقنا على واتساب؟' : "I'm not sure about that. Want me to connect you with our team on WhatsApp?");
  return { reply, products: ids, add, handoff: answer?.handoff === true };
}

/* No model available: answer from the catalog search alone, and say so. */
function offline(question, lang) {
  const found = search(question, { limit: 4 }).results.map((r) => r.p.id);
  const reply = found.length
    ? (lang === 'ar' ? 'دي القطع اللي لقيتها في الكتالوج على طلبك:' : 'Here is what I found in the catalogue for that:')
    : (lang === 'ar' ? 'ملقيتش قطعة مطابقة. ممكن توصفي اللي في بالك بطريقة تانية، أو تكلّمي فريقنا على واتساب.' : 'I could not find a matching piece. Try describing it another way, or talk to our team on WhatsApp.');
  return { reply, products: found, add: null, handoff: !found.length, source: 'catalog' };
}

export default wrap(async (req, res) => {
  if (req.method !== 'POST') fail(405, 'method_not_allowed');
  if (!sameOrigin(req)) fail(403, 'origin');
  const body = await readBody(req, 12 * 1024);
  const lang = body.lang === 'ar' ? 'ar' : 'en';
  const history = (Array.isArray(body.messages) ? body.messages : []).slice(-8)
    .map((m) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: str(m?.content, 500) }))
    .filter((m) => m.content);
  if (!history.length || history[history.length - 1].role !== 'user') fail(400, 'invalid_messages');
  if (configured()) await limit(`ai:${netKey(clientIp(req))}`, 20, 600);

  const question = history[history.length - 1].content;
  const context = body.product && productById(body.product) ? `The shopper is looking at product id "${body.product}".` : '';
  const facts = storeFacts(await stockMap(siteId()));
  const out = await complete([
    { role: 'system', content: SYSTEM(facts, lang) + (context ? `\n${context}` : '') },
    ...history,
  ], { maxTokens: 600, budgetMs: 22_000 });
  if (!out) return send(res, 200, offline(question, lang));
  const parsed = parseJson(out.text);
  if (!parsed) return send(res, 200, offline(question, lang));
  send(res, 200, { ...clean(parsed, lang), source: 'ai', model: out.provider });
});
