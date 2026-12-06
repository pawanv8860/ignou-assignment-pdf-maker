// Cloudflare Worker – IGNOU Assignment PDF Maker का छोटा सर्वर
//
// 1) GET  /start                -> IGNOU का Verification Code (तस्वीर) + session + Programme list
// 2) POST /lookup               -> {s, enr, prog, code} भेजो, छात्र की जानकारी (सिर्फ़ ज़रूरी fields) मिलेगी
// 3) GET  /pdf?url=<ignou pdf>  -> IGNOU Question Paper PDF (या पुराने तरीके से /?url=)
//
// Verification Code छात्र खुद पढ़कर भरता है – Worker उसे न पढ़ता है, न हल करता है।
// Worker कुछ भी सेव नहीं करता। पता, पिता का नाम, मोबाइल आदि आगे नहीं भेजे जाते।

const ALLOWED_ORIGINS = [
  'https://pawanv8860.github.io',
  // अपनी वेबसाइट का डोमेन यहाँ जोड़ें, जैसे 'https://www.yoursite.com'
];
const ISMS = 'https://isms.ignou.ac.in/changeadmdata/';
const PDF_DOMAINS = ['ignou.ac.in'];
const MAX_PDF = 25 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36';

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
const json = (req, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Set-Cookie headers -> "a=b; c=d"
function cookiesFrom(res, prev = '') {
  const jar = new Map(prev.split(/;\s*/).filter(Boolean).map(c => [c.split('=')[0], c]));
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('Set-Cookie') || ''];
  list.join(',').split(/,(?=\s*[A-Za-z0-9_\-]+=)/).forEach(c => {
    const kv = c.split(';')[0].trim();
    if (kv.includes('=')) jar.set(kv.split('=')[0], kv);
  });
  return [...jar.values()].join('; ');
}

function b64(buf) {
  let s = ''; const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function htmlToText(h) {
  return h
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(tr|p|div|li|h\d|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n');
}

function parseDetails(text) {
  const g = re => { const m = text.match(re); return m ? m[1].trim() : ''; };
  const d = {
    name: g(/Welcome\s+([A-Z][A-Z .'-]+?)\s*(?:\n|Enrol|Sign|$)/i),
    enrol: g(/Enrol+ment\s*No\.?\s*:?\s*(\d{9,10})/i),
    prog: g(/Program(?:me)?\s*:\s*([A-Z0-9_()]+)/i),
    medium: g(/Medium\s*:\s*([A-Za-z]+)/i),
    sc: g(/Study\s*Cent(?:re|er)\s*Code\s*:?\s*([A-Z0-9]+)/i),
    rc: '', rcname: '', courses: [],
  };
  const rc = text.match(/Regional\s*Cent(?:re|er)\s*:?\s*(\d+)\s*:\s*([^\n]+?)\s*(?:View Address|\n|$)/i);
  if (rc) { d.rc = rc[1]; d.rcname = rc[2].trim(); }
  const reg = (text.split(/Course Registration Details/i)[1] || '').split(/Compulsory|Information|Contact Us/i)[0];
  const parts = reg.split(/\b(?:Jan|Jul|Feb|Mar|Apr|May|Jun|Aug|Sep|Oct|Nov|Dec)-\d{4}\b/);
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  d.courses = [...new Set((last.match(/\b[A-Z]{2,7}-?\d{1,3}[A-Z]?\b/g) || []))];
  return d;
}

async function start(req) {
  const page = await fetch(ISMS + 'AdmissionStatusNew.ASP', { headers: { 'User-Agent': UA } });
  if (!page.ok) return json(req, { error: 'ignou_down' }, 502);
  let s = cookiesFrom(page);
  const html = await page.text();
  const programs = [...html.matchAll(/<option[^>]*value="([^"]+)"/gi)].map(m => m[1]).filter(v => v && !/select/i.test(v));
  const cap = await fetch(ISMS + 'captcha.asp?r=' + Date.now(), { headers: { 'User-Agent': UA, 'Cookie': s, 'Referer': ISMS + 'AdmissionStatusNew.ASP' } });
  if (!cap.ok) return json(req, { error: 'ignou_down' }, 502);
  s = cookiesFrom(cap, s);
  const type = cap.headers.get('Content-Type') || 'image/gif';
  return json(req, { s, img: `data:${type};base64,${b64(await cap.arrayBuffer())}`, programs });
}

async function lookup(req) {
  let body;
  try { body = await req.json(); } catch { return json(req, { error: 'bad_request' }, 400); }
  const enr = String(body.enr || '').replace(/\D/g, '');
  const prog = String(body.prog || '').trim().toUpperCase();
  const code = String(body.code || '').trim();
  const s = String(body.s || '');
  if (!/^\d{9,10}$/.test(enr) || !/^[A-Z0-9_()]{2,15}$/.test(prog) || !code || !s || s.length > 1000)
    return json(req, { error: 'bad_request' }, 400);

  const form = new URLSearchParams({ EnrNo: enr, program: prog, captchacode: code, Submit: 'Submit' });
  const res = await fetch(ISMS + 'AdmissionStatusNew.ASP', {
    method: 'POST', redirect: 'follow',
    headers: { 'User-Agent': UA, 'Cookie': s, 'Content-Type': 'application/x-www-form-urlencoded', 'Referer': ISMS + 'AdmissionStatusNew.ASP', 'Origin': 'https://isms.ignou.ac.in' },
    body: form.toString(),
  });
  if (!res.ok) return json(req, { error: 'ignou_down' }, 502);
  const text = htmlToText(await res.text());
  const d = parseDetails(text);
  if (!d.enrol && !d.sc) {
    const wrongCode = /verification|captcha|code/i.test(text) && !/Welcome/i.test(text);
    return json(req, { error: wrongCode ? 'wrong_code' : 'not_found' }, 200);
  }
  // सिर्फ़ ज़रूरी जानकारी वापस – पता, पिता का नाम, मोबाइल आदि नहीं
  return json(req, { ok: true, ...d });
}

async function pdf(req, target) {
  const ok = u => {
    try { const p = new URL(u); const h = p.hostname.toLowerCase();
      return ['http:', 'https:'].includes(p.protocol) && PDF_DOMAINS.some(d => h === d || h.endsWith('.' + d)); }
    catch { return false; }
  };
  const fail = (st, m) => new Response(m, { status: st, headers: { ...cors(req), 'Content-Type': 'text/plain' } });
  if (!ok(target)) return fail(400, 'Only IGNOU PDF links are allowed.');
  let res;
  try { res = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': UA } }); } catch { return fail(502, 'Could not download.'); }
  if (!res.ok || !ok(res.url)) return fail(502, 'Could not download.');
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_PDF) return fail(413, 'File too large.');
  if (new TextDecoder().decode(new Uint8Array(buf.slice(0, 5))) !== '%PDF-') return fail(415, 'Not a PDF.');
  return new Response(buf, { headers: { ...cors(req), 'Content-Type': 'application/pdf', 'Cache-Control': 'public, max-age=86400' } });
}

export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    const u = new URL(req.url);
    try {
      if (u.pathname === '/start' && req.method === 'GET') return await start(req);
      if (u.pathname === '/lookup' && req.method === 'POST') return await lookup(req);
      if (u.searchParams.get('url')) return await pdf(req, u.searchParams.get('url'));
      return new Response('IGNOU Assignment PDF Maker – helper is running.', { headers: cors(req) });
    } catch (e) {
      return json(req, { error: 'server_error' }, 500);
    }
  },
};
