import { createHmac } from 'node:crypto';

/**
 * Signs requests Ovra sends to your app, so only Ovra can start work there.
 * Same idea as Stripe webhooks, but with no new secret: the key is an Ovra API key your app
 * already has as OVRA_API_KEY. One signature per key, so whichever key the app holds matches.
 *
 *   x-ovra-timestamp: 1766236800
 *   x-ovra-signature: v1=<hex HMAC-SHA256(key, `${timestamp}.${body}`)>,v1=<…>
 */
export function signatureHeaders(body: string, keys: string[], now = Date.now()) {
  const ts = String(Math.floor(now / 1000));
  const sigs = keys.slice(0, 5).map((k) => `v1=${createHmac('sha256', k).update(`${ts}.${body}`).digest('hex')}`);
  return { 'x-ovra-timestamp': ts, 'x-ovra-signature': sigs.join(',') };
}
