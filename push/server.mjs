// Push service for Kabinenwart: sends Web Push messages (iPhone home screen app, Android, desktop
// browsers) on behalf of PocketBase, which can't do the encryption itself.
//
// No dependencies – only Node's built-in crypto. Stateless: PocketBase keeps the server key (VAPID)
// and passes it along with every message. Only reachable inside the Docker network.
//
//   POST /keys  → a new VAPID key pair { publicKey, privateKey }   (PocketBase asks once and stores it)
//   POST /send  { subscription, payload, vapid: { publicKey, privateKey, subject }, ttl }
//               → { status, gone }   gone: the subscription doesn't exist any more (delete it)
//
// Standards: RFC 8291 (message encryption, aes128gcm), RFC 8292 (VAPID).

import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createECDH, createHmac, createCipheriv, createPrivateKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const PORT = Number(process.env.PORT || 8095);
const HOST = process.env.HOST || "0.0.0.0";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const fromB64u = (s) => Buffer.from(String(s), "base64url");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

/** New VAPID key pair: public key as uncompressed point (65 bytes), private key as JWK. */
export function newKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const raw = Buffer.concat([Buffer.from([4]), fromB64u(jwk.x), fromB64u(jwk.y)]);
  return { publicKey: b64u(raw), privateKey: privateKey.export({ format: "jwk" }) };
}

/** RFC 8291: encrypts the payload for one subscription (keys.p256dh, keys.auth). */
export function encrypt(payload, keys) {
  const uaPublic = fromB64u(keys.p256dh);
  const authSecret = fromB64u(keys.auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error("invalid subscription keys");
  const ecdh = createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const shared = ecdh.computeSecret(uaPublic);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic, Buffer.from([1])]));
  const salt = randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(65, 20);
  return Buffer.concat([header, asPublic, body]);
}

/** RFC 8292: "vapid t=<JWT>, k=<public key>" for the push service of the endpoint. */
export function vapidHeader(endpoint, vapid, now = Date.now()) {
  const header = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject }));
  const key = createPrivateKey({ key: vapid.privateKey, format: "jwk" });
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${vapid.publicKey}`;
}

async function send({ subscription, payload, vapid, ttl = 86400 }) {
  const endpoint = String(subscription?.endpoint || "");
  const url = new URL(endpoint);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !local) throw new Error("endpoint must be https");
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      TTL: String(ttl),
      Urgency: "normal",
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      Authorization: vapidHeader(endpoint, vapid),
    },
    body: encrypt(JSON.stringify(payload), subscription.keys || {}),
    signal: AbortSignal.timeout(10_000),
  });
  // 404/410: the subscription was removed on the device (app deleted, permission withdrawn)
  return { status: res.status, gone: res.status === 404 || res.status === 410 };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 64 * 1024) reject(new Error("too large"));
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = createServer(async (req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  try {
    if (req.method === "GET" && req.url === "/health") return reply(200, { ok: true });
    if (req.method === "POST" && req.url === "/keys") return reply(200, newKeys());
    if (req.method === "POST" && req.url === "/send") return reply(200, await send(await readJson(req)));
    reply(404, { error: "not found" });
  } catch (err) {
    reply(400, { error: String(err.message || err) });
  }
});

// started directly (not imported by the tests)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(PORT, HOST, () => console.log(`push service on ${HOST}:${PORT}`));
}
