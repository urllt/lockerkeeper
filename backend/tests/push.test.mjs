// The push service's encryption and signature, checked from the receiving side (what a phone does).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createECDH, createHmac, createDecipheriv, createPublicKey, randomBytes, verify } from "node:crypto";
import { encrypt, newKeys, vapidHeader } from "../../push/server.mjs";

const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

/** RFC 8291 decryption as done by the browser. */
function decrypt(body, uaEcdh, authSecret) {
  const salt = body.subarray(0, 16);
  const idlen = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idlen);
  const shared = uaEcdh.computeSecret(asPublic);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from("WebPush: info\0"), uaEcdh.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const data = body.subarray(21 + idlen);
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(data.subarray(data.length - 16));
  const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, "last record delimiter");
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

test("push: a message is readable only with the device's keys", () => {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = randomBytes(16);
  const keys = { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") };
  const body = encrypt(JSON.stringify({ title: "Neue Strafe: Zu spät" }), keys);
  assert.deepEqual(JSON.parse(decrypt(body, ua, auth)), { title: "Neue Strafe: Zu spät" });
  const other = createECDH("prime256v1");
  other.generateKeys();
  assert.throws(() => decrypt(body, other, auth));
});

test("push: VAPID signature is valid for the server key and names the push service", () => {
  const vapid = { ...newKeys(), subject: "https://kabinenwart.de" };
  const h = vapidHeader("https://web.push.apple.com/abc", vapid);
  const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, vapid.publicKey);
  const [head, claims, sig] = jwt.split(".");
  const c = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(c.aud, "https://web.push.apple.com");
  assert.equal(c.sub, "https://kabinenwart.de");
  assert.ok(c.exp > Date.now() / 1000);
  const raw = Buffer.from(vapid.publicKey, "base64url");
  const pub = createPublicKey({ key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") }, format: "jwk" });
  assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
});
