// Cloudflare Worker – IGNOU Question Paper proxy
// GitHub Pages PHP नहीं चलाता, इसलिए qp-proxy.php की जगह यह Worker इस्तेमाल करें।
// Cloudflare Dashboard → Workers & Pages → Create Worker → यह कोड पेस्ट करें → Deploy.
// फिर index.html में CONFIG.proxy = 'https://<your-worker>.workers.dev' कर दें।

const ALLOWED_DOMAINS = ['ignou.ac.in'];
const MAX_BYTES = 25 * 1024 * 1024;

const allowed = (u) => {
  try {
    const p = new URL(u);
    if (!['http:', 'https:'].includes(p.protocol)) return false;
    const h = p.hostname.toLowerCase();
    return ALLOWED_DOMAINS.some(d => h === d || h.endsWith('.' + d));
  } catch { return false; }
};

const cors = { 'Access-Control-Allow-Origin': '*' };
const fail = (status, msg) => new Response(msg, { status, headers: { ...cors, 'Content-Type': 'text/plain' } });

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    const target = new URL(request.url).searchParams.get('url') || '';
    if (!allowed(target)) return fail(400, 'Only IGNOU PDF links are allowed.');

    let res;
    try {
      res = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AssignmentHelper/1.0)' } });
    } catch { return fail(502, 'Could not download the file.'); }
    if (!res.ok) return fail(502, 'Could not download the file.');
    if (!allowed(res.url)) return fail(400, 'Redirected outside IGNOU.');

    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return fail(413, 'File too large.');
    const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)));
    if (head !== '%PDF-') return fail(415, 'The link is not a PDF file.');

    return new Response(buf, {
      headers: { ...cors, 'Content-Type': 'application/pdf', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }
    });
  }
};
