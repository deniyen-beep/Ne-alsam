// Ürün fotoğrafı bulur: önce Unsplash, yoksa Pexels. Anahtarlar Vercel'de saklanır, telefona gitmez.
//   UNSPLASH_ACCESS_KEY  (unsplash.com/developers → New Application → Access Key)
//   PEXELS_API_KEY       (pexels.com/api)
// GET /api/gorsel?q=<İngilizce arama ifadesi>&t=<ürün|deneyim|kendin yap>  →  { url, sayfa, kaynak, fotografci }  ya da  { yok: true }
const UTM = "utm_source=ne_alsam&utm_medium=referral";

// Fotoğraf seçimi: 15 sonuç içinden açıklaması ürünle en çok eşleşeni seç.
// Ürünlerde insan, el, eski/"vintage" fotoğraflar elenir; deneyimlerde (sinema, atölye...) insan olabilir.
const INSAN = /\b(man|men|woman|women|person|people|boy|girl|child|children|kid|kids|guy|lady|runner|athlete|portrait|selfie|couple|family|crowd|player)\b/;
const EL = /\b(hand|hands|arm|arms|holding|wearing|finger|fingers)\b/;
const ESKI = /\b(vintage|old|antique|retro|aged|worn|rusty|abandoned)\b/;
const BOS = new Set(["and", "with", "for", "the", "set", "kit", "mini", "small", "big", "gift"]);
function puanla(f, q, urun) {
  const metin = ` ${[f.alt_description, f.description, ...(f.tags || []).map(x => x.title)].filter(Boolean).join(" ").toLowerCase()} `;
  const kelimeler = q.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !BOS.has(w));
  let p = 0;
  for (const k of kelimeler) if (metin.includes(k.replace(/s$/, ""))) p += 4;
  if (urun) {
    if (INSAN.test(metin)) p -= 12;
    if (EL.test(metin)) p -= 4;
    if (ESKI.test(metin) && !ESKI.test(q.toLowerCase())) p -= 6;
    if (/\b(white background|isolated|product|studio|minimal|flat lay|on (a )?(table|desk))\b/.test(metin)) p += 2;
  }
  return p + Math.min(2, Math.log10((f.likes || 0) + 1) / 2);
}
async function unsplash(q, anahtar, urun) {
  const r = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=15&orientation=squarish&content_filter=high`, {
    headers: { Authorization: `Client-ID ${anahtar}`, "Accept-Version": "v1" }, signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) { console.error("Unsplash hatası:", r.status); return { hata: true }; }
  const sonuclar = ((await r.json()).results || []).filter(x => x?.urls);
  if (!sonuclar.length) return null;
  const sirali = sonuclar.map(x => [puanla(x, q, urun), x]).sort((a, b) => b[0] - a[0]);
  // En iyisi bile ürüne hiç benzemiyorsa (ör. hep insan fotoğrafı) boş dön, bir sonraki sadeleştirilmiş arama denensin
  if (urun && sirali[0][0] < 0) return null;
  const f = sirali[0][1];
  return { url: f.urls.raw ? `${f.urls.raw}${f.urls.raw.includes("?") ? "&" : "?"}w=600&h=600&fit=crop&crop=entropy&q=80&auto=format` : (f.urls.small || f.urls.regular), sayfa: `${f.links?.html || "https://unsplash.com"}?${UTM}`, kaynak: "Unsplash", kaynakLink: `https://unsplash.com/?${UTM}`,
    fotografci: String(f.user?.name || "").slice(0, 60), fotografciLink: f.user?.links?.html ? `${f.user.links.html}?${UTM}` : "" };
}

async function pexels(q, anahtar) {
  const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=5&orientation=square&size=medium`, {
    headers: { Authorization: anahtar }, signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) { console.error("Pexels hatası:", r.status); return { hata: true }; }
  const f = ((await r.json()).photos || [])[0];
  if (!f?.src) return null;
  return { url: f.src.large || f.src.medium, sayfa: f.url, kaynak: "Pexels", fotografci: String(f.photographer || "").slice(0, 60) };
}

export default async function handler(req, res) {
  const q = String(req.query?.q || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const urun = req.query?.t !== "deneyim";   // deneyimlerde insanlı sahneler serbest
  const gonder = (o, onbellek) => {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    // Aynı arama için Vercel'in önbelleği 1 gün cevap verir: kota korunur, fotoğraflar hızlı gelir
    res.setHeader("Cache-Control", onbellek ? "public, s-maxage=86400, stale-while-revalidate=604800" : "no-store");
    res.end(JSON.stringify(o));
  };
  const kaynaklar = [[unsplash, process.env.UNSPLASH_ACCESS_KEY], [pexels, process.env.PEXELS_API_KEY]].filter(([, k]) => k);
  if (!kaynaklar.length || q.length < 2) return gonder({ yok: true }, false);
  // Sonuç çıkmazsa ifadeyi sadeleştir: "portable mini basketball hoop" → "basketball hoop" → "hoop"
  const kelime = q.split(" "), denemeler = [...new Set([q, kelime.slice(-2).join(" "), kelime.slice(-1)[0]])].filter(x => x.length > 2);
  let hataVar = false;
  for (const deneme of denemeler) {
    for (const [fn, anahtar] of kaynaklar) {
      try { const s = await fn(deneme, anahtar, urun); if (s?.url) return gonder(s, true); if (s?.hata) hataVar = true; }
      catch (e) { hataVar = true; console.error("gorsel:", e?.message); }
    }
    if (hataVar) break;   // kota/bağlantı sorunu varsa boşuna deneme
  }
  return gonder({ yok: true }, !hataVar);
}
