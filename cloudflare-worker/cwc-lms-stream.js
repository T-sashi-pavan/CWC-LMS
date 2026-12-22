/**
 * CWC LMS Protected Google Drive Video Streaming Worker
 *
 * Required Cloudflare Worker Secrets (Settings -> Variables and Secrets):
 *   - GOOGLE_CLIENT_EMAIL   : Service Account client_email
 *   - GOOGLE_PRIVATE_KEY    : Service Account private_key (PEM)
 *   - STREAM_SIGNING_SECRET : Shared HMAC secret matching backend LMS_STREAM_SECRET
 *
 * Query params:
 *   GET /?fid=<drive_file_id>&exp=<unix_epoch_seconds>&sig=<hmac_sha256_hex>
 */

let cachedToken = "";
let tokenExpiresAt = 0;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, Content-Type",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges, Content-Type",
};

function b64url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(clean);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

async function verifySignature(fid, exp, sig, secret) {
  if (!fid || !exp || !sig || !secret) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${fid}:${exp}`));
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

async function getGoogleAccessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && now < tokenExpiresAt - 60) return cachedToken;

  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: env.GOOGLE_CLIENT_EMAIL,
      scope: "https://www.googleapis.com/auth/drive.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );

  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(env.GOOGLE_PRIVATE_KEY),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput),
  );
  const assertion = `${signingInput}.${b64url(signature)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${assertion}`,
  });

  if (!res.ok) {
    throw new Error(`Google OAuth failed (${res.status})`);
  }
  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiresAt = now + Number(data.expires_in || 3600);
  return cachedToken;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const fid = (url.searchParams.get("fid") || "").trim();
    const exp = (url.searchParams.get("exp") || "").trim();
    const sig = (url.searchParams.get("sig") || "").trim().toLowerCase();

    if (!/^[A-Za-z0-9_-]{10,120}$/.test(fid)) {
      return new Response("Invalid file id", { status: 400, headers: CORS_HEADERS });
    }
    const ok = await verifySignature(fid, exp, sig, env.STREAM_SIGNING_SECRET);
    if (!ok) {
      return new Response("Unauthorized or expired stream link", { status: 403, headers: CORS_HEADERS });
    }

    try {
      const token = await getGoogleAccessToken(env);
      const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?alt=media&supportsAllDrives=true`;
      const driveHeaders = { Authorization: `Bearer ${token}` };
      const range = request.headers.get("Range");
      if (range) driveHeaders["Range"] = range;

      const driveRes = await fetch(driveUrl, { method: request.method, headers: driveHeaders });
      const outHeaders = new Headers(CORS_HEADERS);
      for (const h of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"]) {
        const v = driveRes.headers.get(h);
        if (v) outHeaders.set(h, v);
      }
      if (!outHeaders.has("Accept-Ranges")) outHeaders.set("Accept-Ranges", "bytes");
      outHeaders.set("Cache-Control", "private, no-store");

      return new Response(request.method === "HEAD" ? null : driveRes.body, {
        status: driveRes.status,
        headers: outHeaders,
      });
    } catch (err) {
      return new Response(`Stream error: ${err.message}`, { status: 502, headers: CORS_HEADERS });
    }
  },
};
