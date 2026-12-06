<?php
/*
 * qp-proxy.php
 * IGNOU की साइट से Question Paper की PDF लाकर ब्राउज़र को देता है।
 * (ब्राउज़र सीधे दूसरी वेबसाइट से फ़ाइल नहीं ले सकता, इसलिए यह फ़ाइल चाहिए।)
 * सुरक्षा: सिर्फ़ नीचे दिए गए डोमेन से, सिर्फ़ PDF फ़ाइलें, 25 MB तक।
 * इस फ़ाइल को HTML पेज वाले फ़ोल्डर में ही अपलोड करें।
 */

$ALLOWED_DOMAINS = ['ignou.ac.in'];   // ज़रूरत हो तो और डोमेन जोड़ें
$MAX_BYTES = 25 * 1024 * 1024;

function fail($code, $msg) { http_response_code($code); header('Content-Type: text/plain; charset=utf-8'); exit($msg); }

function host_allowed($url, $domains) {
    $p = parse_url($url);
    if (!$p || !in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true)) return false;
    $host = strtolower($p['host'] ?? '');
    foreach ($domains as $d) {
        if ($host === $d || substr($host, -strlen('.' . $d)) === '.' . $d) return true;
    }
    return false;
}

$url = trim($_GET['url'] ?? '');
if ($url === '' || !host_allowed($url, $ALLOWED_DOMAINS)) fail(400, 'Only IGNOU PDF links are allowed.');

$data = '';
$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_MAXREDIRS      => 3,
    CURLOPT_PROTOCOLS      => CURLPROTO_HTTP | CURLPROTO_HTTPS,
    CURLOPT_REDIR_PROTOCOLS=> CURLPROTO_HTTP | CURLPROTO_HTTPS,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT        => 60,
    CURLOPT_USERAGENT      => 'Mozilla/5.0 (compatible; AssignmentHelper/1.0)',
    CURLOPT_WRITEFUNCTION  => function ($ch, $chunk) use (&$data, $MAX_BYTES) {
        $data .= $chunk;
        return strlen($data) > $MAX_BYTES ? 0 : strlen($chunk);   // बहुत बड़ी फ़ाइल हो तो रोक दें
    },
]);
$ok = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$final = curl_getinfo($ch, CURLINFO_EFFECTIVE_URL);
curl_close($ch);

if (!$ok || $status !== 200) fail(502, 'Could not download the file.');
if (!host_allowed($final, $ALLOWED_DOMAINS)) fail(400, 'Redirected outside IGNOU.');
if (substr($data, 0, 5) !== '%PDF-') fail(415, 'The link is not a PDF file.');

header('Content-Type: application/pdf');
header('Content-Length: ' . strlen($data));
header('Cache-Control: public, max-age=86400');
header('X-Content-Type-Options: nosniff');
echo $data;
