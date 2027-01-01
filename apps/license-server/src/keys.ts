import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateSigningKeyPair, publicKeyFromPrivate } from '@dentclinic/shared/license-token';

export interface SigningKeys {
  privateKeyPem: string;
  /** Base64 DER public key, pasted into each clinic package's license.json. */
  publicKey: string;
}

/**
 * Loads the Ed25519 signing key from <storage>/signing-key.pem, or creates it on the first start
 * (mode 600). Losing this file means every installation must receive a new license.json: it is
 * listed in the backup instructions. The private key is never sent over HTTP.
 */
export function loadSigningKeys(storageDir: string): SigningKeys {
  const file = path.join(storageDir, 'signing-key.pem');
  if (!existsSync(file)) {
    mkdirSync(storageDir, { recursive: true, mode: 0o700 });
    const pair = generateSigningKeyPair();
    try {
      writeFileSync(file, pair.privateKeyPem, { mode: 0o600, flag: 'wx' });
      return pair;
    } catch {
      /* created meanwhile by another process: read it */
    }
  }
  const privateKeyPem = readFileSync(file, 'utf8');
  return { privateKeyPem, publicKey: publicKeyFromPrivate(privateKeyPem) };
}
