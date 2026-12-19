// Ürün fotoğrafı bulur (Pexels). Anahtar Vercel'de PEXELS_API_KEY olarak saklanır, telefona gitmez.
// GET /api/gorsel?q=<İngilizce arama ifadesi>  →  { url, sayfa, kaynak, fotografci }  ya da  { yok: true }
export default async function handler(req, res) {
  const q = String(req.query?.q || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const gonder = (kod, o, onbellek) => {
    res.statusCode = kod;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    // Aynı arama için Vercel'in önbelleği 1 gün cevap verir: Pexels kotası korunur, fotoğraflar hızlı gelir
    res.setHeader("Cache-Control", onbellek ? "public, s-maxage=86400, stale-while-revalidate=604800" : "no-store");
    res.end(JSON.stringify(o));
  };
  const anahtar = process.env.PEXELS_API_KEY;
  if (!anahtar || q.length < 2) return gonder(200, { yok: true }, false);
  try {
    const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=6&orientation=square&size=medium`, {
      headers: { Authorization: anahtar }, signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) { console.error("Pexels hatası:", r.status); return gonder(200, { yok: true }, false); }
    const j = await r.json();
    const f = (j.photos || [])[0];
    if (!f?.src) return gonder(200, { yok: true }, true);
    return gonder(200, { url: f.src.large || f.src.medium, sayfa: f.url, kaynak: "Pexels", fotografci: String(f.photographer || "").slice(0, 60) }, true);
  } catch (e) {
    console.error("Pexels:", e?.message);
    return gonder(200, { yok: true }, false);
  }
}
