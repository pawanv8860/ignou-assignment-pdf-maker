# IGNOU Assignment PDF Maker (TEE December 2026)

छात्रों के लिए एक सहायक टूल: पहला पेज, ID Card, Question Paper और हाथ से लिखे उत्तर जोड़कर
IGNOU OAMS गाइडलाइन के अनुसार एक PDF बनाता है (20 MB से कम, नाम `Enrolment_COURSECODE.pdf`)।
सारी प्रोसेसिंग छात्र के ब्राउज़र में होती है। यह IGNOU की आधिकारिक वेबसाइट नहीं है।

## फ़ाइलें
| फ़ाइल | काम |
|---|---|
| `index.html` | मुख्य पेज |
| `courses.json` | Course Code → Question Paper PDF लिंक की लिस्ट (सर्च के लिए) |
| `cloudflare-worker.js` | GitHub Pages / Cloudflare पर Question Paper लाने के लिए proxy |
| `qp-proxy.php` | WordPress/PHP होस्टिंग पर वही proxy |

## GitHub Pages पर चलाना
1. Repo → Settings → Pages → Source: `main` branch, `/ (root)` → Save.
2. पेज खुलेगा: `https://<username>.github.io/<repo>/`

## Question Paper सर्च/लिंक चालू करना
1. Cloudflare Dashboard → Workers & Pages → Create → Worker → `cloudflare-worker.js` का कोड पेस्ट → Deploy.
2. `index.html` में `CONFIG.proxy` को Worker के URL से बदलें, जैसे `https://ignou-qp.yourname.workers.dev`.

## courses.json में पेपर जोड़ना
```json
{ "code": "MEG-01", "title": "British Poetry", "programme": "MEG", "medium": "English", "url": "https://...pdf" }
```
