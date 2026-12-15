/// <reference path="../pb_data/types.d.ts" />

/**
 * Security headers for every response (PocketBase already sends X-Frame-Options, nosniff, …;
 * the Content-Security-Policy comes with the page itself, see web/vite.config.ts):
 * - Referrer-Policy: other sites (maps, handball.net) don't learn which page – e.g. the team link
 *   with its secret code – the visitor came from.
 * - Permissions-Policy: no camera, microphone, location, payment for this site.
 * - Strict-Transport-Security: browsers always use HTTPS (only counts on HTTPS, i.e. behind
 *   Cloudflare; not for subdomains).
 */
routerUse((e) => {
  const h = e.response.header();
  h.set("Referrer-Policy", "same-origin");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  h.set("Strict-Transport-Security", "max-age=31536000");
  return e.next();
});
