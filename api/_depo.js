// Küçük Redis yardımcısı (Upstash REST). Vercel → Storage/Marketplace → Upstash for Redis
// eklendiğinde KV_REST_API_URL + KV_REST_API_TOKEN (ya da UPSTASH_REDIS_REST_URL/TOKEN) kendiliğinden gelir.
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
export const depoVar = () => !!(URL_() && TOKEN());

export async function komut(...args) {
  const r = await fetch(URL_(), {
    method: "POST", headers: { Authorization: `Bearer ${TOKEN()}`, "Content-Type": "application/json" },
    body: JSON.stringify(args), signal: AbortSignal.timeout(8000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Depo hatası: " + (j.error || r.status));
  return j.result;
}

// Bildirim anahtarları (VAPID): ortamda varsa onlar, yoksa ilk seferde üretilip depoda saklanır
export async function vapidAnahtarlari(webpush) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  const kayitli = await komut("GET", "na:vapid");
  if (kayitli) return JSON.parse(kayitli);
  const yeni = webpush.generateVAPIDKeys();
  // Aynı anda iki istek gelirse ilk yazılan kazansın
  await komut("SET", "na:vapid", JSON.stringify(yeni), "NX");
  return JSON.parse(await komut("GET", "na:vapid"));
}
