import { buildPushPayload } from "@block65/webcrypto-web-push";

const ALLOWED_ORIGIN = "https://rettmax.github.io";
const MAX_BYTES = 2_000_000;
const VAPID_PUBLIC_KEY = "BFnytl3nW5cUaCXAJwGrKHc85TTgFq_B5mJe4V0Sgr1aYa4ItZFCEfG_SdqD3w_x8Wj7VbjJUD2fGTRs-szQkts";

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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
function safeFeedUrl(value) {
  let url;
  try { url = new URL(String(value || "").replace(/^webcal:/i, "https:")); }
  catch { return null; }
  const host = url.hostname.toLowerCase();
  const blockedHost = host === "localhost" || host.endsWith(".localhost") ||
    host.endsWith(".local") || host.endsWith(".internal") ||
    /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) || /^0\./.test(host) ||
    /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host) ||
    host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:");
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      blockedHost || !host.includes(".") || host.includes("\\0")) return null;
  return url;
}
function decodeJwtPayload(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
  } catch { return null; }
}
async function authContext(request) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Anmeldung erforderlich.");
  const claims = decodeJwtPayload(token);
  const uid = claims?.sub;
  const projectId = String(claims?.iss || "").replace("https://securetoken.google.com/", "");
  if (!uid || !projectId || projectId === claims?.iss) throw new Error("Ungültiges Anmeldetoken.");
  return { token, uid, projectId };
}
async function firestoreGet(ctx, path) {
  const url = "https://firestore.googleapis.com/v1/projects/" +
    encodeURIComponent(ctx.projectId) + "/databases/(default)/documents/" + path;
  const res = await fetch(url, { headers: { Authorization: "Bearer " + ctx.token } });
  if (!res.ok) throw new Error(res.status === 403 ? "Keine Berechtigung für diese Aktion." : "Firestore konnte nicht gelesen werden (" + res.status + ").");
  return res.json();
}
function fieldString(fields, name) { return fields?.[name]?.stringValue || ""; }
function fieldStrings(fields, name) {
  return (fields?.[name]?.arrayValue?.values || []).map(x => x.stringValue).filter(Boolean);
}
async function verifyOwnAccount(ctx) {
  await firestoreGet(ctx, "users/" + encodeURIComponent(ctx.uid));
}
async function saveSubscription(request, env) {
  const ctx = await authContext(request);
  await verifyOwnAccount(ctx);
  const body = await request.json();
  const sub = body.subscription;
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error("Push-Abonnement unvollständig.");
  const endpoint = new URL(sub.endpoint);
  if (endpoint.protocol !== "https:") throw new Error("Ungültiger Push-Endpunkt.");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
  const id = Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
  await env.PUSH_SUBSCRIPTIONS.put("user:" + ctx.uid + ":" + id, JSON.stringify(sub));
  return { ok: true };
}
async function sendToUser(env, uid, payload) {
  const listed = await env.PUSH_SUBSCRIPTIONS.list({ prefix: "user:" + uid + ":" });
  let sent = 0, removed = 0, failed = 0;
  const vapid = {
    subject: env.VAPID_SUBJECT,
    publicKey: VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY
  };
  for (const key of listed.keys) {
    const raw = await env.PUSH_SUBSCRIPTIONS.get(key.name);
    if (!raw) continue;
    try {
      const subscription = JSON.parse(raw);
      const request = await buildPushPayload({ data: JSON.stringify(payload), options: { ttl: 86400 } }, subscription, vapid);
      const response = await fetch(subscription.endpoint, request);
      if (response.status === 404 || response.status === 410) {
        await env.PUSH_SUBSCRIPTIONS.delete(key.name); removed++;
      } else if (response.ok) sent++;
      else failed++;
    } catch (error) {
      failed++;
    }
  }
  return { sent, removed, failed };
}
async function notifyMeeting(request, env) {
  const ctx = await authContext(request);
  const body = await request.json();
  const groupId = String(body.groupId || "");
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(groupId)) throw new Error("Ungültige Gruppe.");
  const groupDoc = await firestoreGet(ctx, "groups/" + encodeURIComponent(groupId));
  const fields = groupDoc.fields || {};
  const memberIds = fieldStrings(fields, "memberIds");
  if (!memberIds.includes(ctx.uid) || fieldString(fields, "createdBy") !== ctx.uid) {
    throw new Error("Nur der Gruppenersteller kann Treffen-Benachrichtigungen auslösen.");
  }
  const groupName = fieldString(fields, "name") || "deiner Gruppe";
  const title = String(body.meetingTitle || "").trim().slice(0, 100);
  const date = String(body.date || "");
  const start = String(body.start || "");
  const end = String(body.end || "");
  const place = String(body.place || "").trim().slice(0, 100);
  const action = body.action === "deleted" ? "gelöschtes Gruppentreffen" : body.action === "updated" ? "bearbeitetes Gruppentreffen" : "neues Gruppentreffen";
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
    throw new Error("Ungültige Treffen-Daten.");
  }
  const recipients = memberIds.filter(id => id !== ctx.uid);
  const payload = {
    title: body.action === "deleted" ? "Gruppentreffen abgesagt" : body.action === "updated" ? "Gruppentreffen geändert" : "Neues Gruppentreffen",
    body: groupName + ": " + title + (body.action === "deleted" ? " am " + date + " wurde abgesagt." : " am " + date + " von " + start + " bis " + end + " Uhr" + (place ? " · " + place : "")),
    url: "/MeetTogether/"
  };
  const results = await Promise.all(recipients.map(uid => sendToUser(env, uid, payload)));
  return { ok: true, action, recipients: recipients.length, sent: results.reduce((n, x) => n + x.sent, 0), failed: results.reduce((n, x) => n + x.failed, 0), removed: results.reduce((n, x) => n + x.removed, 0) };
}
async function notifyMeetingResponse(request, env) {
  const ctx = await authContext(request);
  const body = await request.json();
  const groupId = String(body.groupId || "");
  const meetingId = String(body.meetingId || "");
  const status = String(body.status || "");
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(groupId) || !/^[A-Za-z0-9_-]{10,100}$/.test(meetingId)) {
    throw new Error("Ungültige Gruppe oder ungültiges Treffen.");
  }
  if (!["accepted", "declined", "pending"].includes(status)) throw new Error("Ungültige Rückmeldung.");
  const groupDoc = await firestoreGet(ctx, "groups/" + encodeURIComponent(groupId));
  const fields = groupDoc.fields || {};
  const memberIds = fieldStrings(fields, "memberIds");
  if (!memberIds.includes(ctx.uid)) throw new Error("Du bist kein Mitglied dieser Gruppe.");
  const meetingDoc = await firestoreGet(ctx, "groups/" + encodeURIComponent(groupId) + "/meetings/" + encodeURIComponent(meetingId));
  const meetingFields = meetingDoc.fields || {};
  const groupName = fieldString(fields, "name") || "deiner Gruppe";
  const meetingTitle = fieldString(meetingFields, "title") || "Gruppentreffen";
  const date = fieldString(meetingFields, "date");
  const start = fieldString(meetingFields, "start");
  const end = fieldString(meetingFields, "end");
  let memberName = "Ein Gruppenmitglied";
  try {
    const profileDoc = await firestoreGet(ctx, "publicProfiles/" + encodeURIComponent(ctx.uid));
    memberName = fieldString(profileDoc.fields || {}, "displayName") || memberName;
  } catch {}
  const change = status === "accepted" ? "zugesagt" : status === "declined" ? "abgesagt" : "die Rückmeldung zurückgenommen";
  const recipients = memberIds.filter(id => id !== ctx.uid);
  const results = await Promise.all(recipients.map(uid => sendToUser(env, uid, {
    title: "Neue Rückmeldung zum Gruppentreffen",
    body: groupName + ": " + memberName + " hat für „" + meetingTitle + "“ " + change + (date ? " (" + date + (start ? ", " + start + (end ? "–" + end : "") + " Uhr" : "") + ")" : "") + ".",
    url: "/MeetTogether/"
  })));
  return { ok: true, recipients: recipients.length, sent: results.reduce((n, x) => n + x.sent, 0), failed: results.reduce((n, x) => n + x.failed, 0) };
}
async function notifyGroup(request, env) {
  const ctx = await authContext(request);
  const body = await request.json();
  const groupId = String(body.groupId || "");
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(groupId)) throw new Error("Ungültige Gruppe.");
  const groupDoc = await firestoreGet(ctx, "groups/" + encodeURIComponent(groupId));
  const fields = groupDoc.fields || {};
  const memberIds = fieldStrings(fields, "memberIds");
  if (!memberIds.includes(ctx.uid)) throw new Error("Du bist kein Mitglied dieser Gruppe.");
  const groupName = fieldString(fields, "name") || "deiner Gruppe";
  const date = String(body.date || "");
  const start = String(body.start || "");
  const end = String(body.end || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
    throw new Error("Ungültige Termindaten.");
  }
  const recipients = memberIds.filter(id => id !== ctx.uid);
  const results = await Promise.all(recipients.map(uid => sendToUser(env, uid, {
    title: "Neuer Terminvorschlag",
    body: groupName + ": " + date + " von " + start + " bis " + end + " Uhr",
    url: "/MeetTogether/"
  })));
  return { ok: true, recipients: recipients.length, sent: results.reduce((n, x) => n + x.sent, 0) };
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (request.method !== "POST" || origin !== ALLOWED_ORIGIN) return json({ error: "Not allowed" }, 403, origin);
    const path = new URL(request.url).pathname;
    if (path === "/push/subscribe" || path === "/push/notify-group" || path === "/push/notify-meeting" || path === "/push/notify-meeting-response") {
      try {
        if (!env.PUSH_SUBSCRIPTIONS || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
          return json({ error: "Push-Dienst ist noch nicht vollständig konfiguriert." }, 503, origin);
        }
        const result = path === "/push/subscribe"
          ? await saveSubscription(request, env)
          : path === "/push/notify-meeting" ? await notifyMeeting(request, env) : path === "/push/notify-meeting-response" ? await notifyMeetingResponse(request, env) : await notifyGroup(request, env);
        return json(result, 200, origin);
      } catch (error) {
        return json({ error: error.message || "Push-Anfrage fehlgeschlagen." }, 400, origin);
      }
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, origin); }
    const url = safeFeedUrl(body.url);
    if (!url) return json({ error: "Bitte einen öffentlichen HTTPS- oder webcal-Kalenderlink verwenden." }, 400, origin);
    try {
      const options = {
        method: "GET", redirect: "manual",
        headers: { "Accept": "text/calendar, text/plain;q=0.9, */*;q=0.1" },
        signal: AbortSignal.timeout(15000)
      };
      let upstream = await fetch(url.toString(), options);
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get("Location");
        if (!location) return json({ error: "Der Kalenderanbieter lieferte eine ungültige Weiterleitung." }, 502, origin);
        const redirected = safeFeedUrl(new URL(location, url).toString());
        if (!redirected) return json({ error: "Weiterleitung zu einer nicht unterstützten Adresse blockiert." }, 502, origin);
        upstream = await fetch(redirected.toString(), options);
      }
      if (!upstream.ok) return json({ error: "Kalenderanbieter antwortete mit HTTP " + upstream.status }, 502, origin);
      const length = Number(upstream.headers.get("Content-Length") || 0);
      if (length > MAX_BYTES) return json({ error: "Kalenderdatei ist zu groß." }, 413, origin);
      const text = await upstream.text();
      if (new TextEncoder().encode(text).length > MAX_BYTES) return json({ error: "Kalenderdatei ist zu groß." }, 413, origin);
      if (!text.includes("BEGIN:VCALENDAR") || !text.includes("END:VCALENDAR"))
        return json({ error: "Die Adresse liefert keinen gültigen ICS-Kalenderfeed." }, 502, origin);
      return new Response(text, {
        status: 200,
        headers: { ...corsHeaders(origin), "Content-Type": "text/calendar; charset=utf-8", "X-Content-Type-Options": "nosniff" }
      });
    } catch (error) {
      return json({ error: "Kalenderfeed konnte nicht abgerufen werden." }, 502, origin);
    }
  }
};
