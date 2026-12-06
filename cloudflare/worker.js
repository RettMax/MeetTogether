const ALLOWED_ORIGIN = "https://rettmax.github.io";
const MAX_BYTES = 2_000_000;

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" }
  });
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST" || origin !== ALLOWED_ORIGIN) {
      return json({ error: "Not allowed" }, 403, origin);
    }

    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON" }, 400, origin); }

    let url;
    try {
      url = new URL(String(body.url || "").replace(/^webcal:/i, "https:"));
    } catch {
      return json({ error: "Invalid calendar URL" }, 400, origin);
    }

    const hostAllowed = url.protocol === "https:" &&
      (url.hostname === "icloud.com" || url.hostname.endsWith(".icloud.com"));
    if (!hostAllowed || !url.pathname.includes("/published/") || url.username || url.password) {
      return json({ error: "Only public iCloud calendar links are supported" }, 400, origin);
    }

    try {
      const upstream = await fetch(url.toString(), {
        method: "GET",
        redirect: "follow",
        headers: { "Accept": "text/calendar, text/plain;q=0.9, */*;q=0.1" },
        signal: AbortSignal.timeout(12000)
      });
      if (!upstream.ok) return json({ error: "iCloud returned HTTP " + upstream.status }, 502, origin);
      const text = await upstream.text();
      if (text.length > MAX_BYTES) return json({ error: "Calendar file is too large" }, 413, origin);
      if (!text.includes("BEGIN:VCALENDAR")) return json({ error: "The iCloud response is not a valid calendar file" }, 502, origin);
      return new Response(text, {
        status: 200,
        headers: {
          ...corsHeaders(origin),
          "Content-Type": "text/calendar; charset=utf-8",
          "X-Content-Type-Options": "nosniff"
        }
      });
    } catch (error) {
      return json({ error: "Could not retrieve the iCloud calendar" }, 502, origin);
    }
  }
};
