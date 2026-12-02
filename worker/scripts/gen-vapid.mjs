// Génère la paire de clés VAPID des notifications (une seule fois).
// - écrit la clé privée (JWK) dans vapid-private.json (ignoré par git) ;
// - affiche la clé publique à mettre dans wrangler.toml (VAPID_PUBLIC) et dans l'appli.
// Ensuite : npx wrangler secret put VAPID_PRIVATE_JWK < vapid-private.json  puis supprimer le fichier.
import { writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';

const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
const b64url = (u8) => Buffer.from(u8).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

writeFileSync('vapid-private.json', JSON.stringify({ kty: jwk.kty, crv: jwk.crv, d: jwk.d, x: jwk.x, y: jwk.y }));
console.log(b64url(raw));
