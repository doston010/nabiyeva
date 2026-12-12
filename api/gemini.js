export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const apiVersion = process.env.GEMINI_API_VERSION || "v1beta";

  if (req.method === "GET") {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}?key=${encodeURIComponent(apiKey)}`
      );
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        return res.status(r.status).json({ error: body.error?.message || "Gemini API health check failed" });
      }
      return res.status(200).json({ ok: true });
    } catch (error) {
      return res.status(502).json({ error: error.message || "Gemini API unavailable" });
    }
  }

  if (!req.body || typeof req.body !== "object") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }

  const url = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body)
    });

    const text = await r.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: { message: text || "Invalid Gemini response" } };
    }

    if (!r.ok) {
      return res.status(r.status).json(body);
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(body);
  } catch (error) {
    return res.status(502).json({ error: { message: error.message || "Gemini API unavailable" } });
  }
}
