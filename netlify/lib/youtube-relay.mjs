import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const encryptKey = secret => createHash('sha256').update('legion-youtube-relay:').update(secret).digest();

export function sealDestination(destination, secret) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptKey(secret), nonce);
  const bytes = Buffer.concat([cipher.update(destination), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), bytes]).toString('base64');
}

export function openDestination(sealed, secret) {
  const bytes = Buffer.from(sealed, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', encryptKey(secret), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
}

export async function relayRequest({ action, streamId, destination, appId, secret }) {
  if (!appId || !secret) throw new Error('YouTube relay is not available on this site.');
  const nonce = randomBytes(8).toString('hex');
  const now = Date.now();
  const timestamp = Math.floor(now / 1000).toString();
  const signature = createHash('md5').update(`${appId}${nonce}${secret}${timestamp}`).digest('hex');
  const url = new URL('https://rtc-api.zego.im/');
  url.search = new URLSearchParams({
    Action: action === 'start' ? 'CreatCDNTransferRule' : 'DeleteCDNTransferRule',
    AppId: appId, SignatureNonce: nonce, Timestamp: timestamp, Signature: signature, SignatureVersion: '2.0',
    StreamId: streamId, Sequence: String(now), CDNUrl: destination,
  });
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12_000) }).catch(() => null);
  const payload = await response?.json().catch(() => null);
  if (!response?.ok || payload?.Code !== 0) {
    throw new Error(action === 'start'
      ? 'ZEGO did not accept the YouTube relay. Verify that CDN forwarding to YouTube RTMPS is enabled for this project.'
      : 'ZEGO did not confirm that the YouTube relay was disconnected. Try again.');
  }
}
