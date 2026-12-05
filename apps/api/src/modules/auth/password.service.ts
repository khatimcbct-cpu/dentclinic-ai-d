import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomToken } from '../../common/utils/crypto.js';

/**
 * Argon2id password hashing (OWASP 2024 baseline: m=19 MiB, t=2, p=1).
 * Argon2id is the library's default algorithm.
 */
export const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 } as const;

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /** Spends the same time as a real verification, so unknown e-mails cannot be detected by timing. */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash(randomToken(16));
    await this.verify(await this.dummyHash, password);
  }
}
