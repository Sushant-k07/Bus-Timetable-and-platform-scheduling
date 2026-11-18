// passwords.js (E4): password hashing with Node's built-in scrypt
// (handbook 4.20: "passwords are stored hashed").
// Stored format:  scrypt$<salt hex>$<hash hex>
// scrypt is slow on purpose, so guessing passwords from a stolen hash is hard.

import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;

// hashPassword: returns the string to store in users.password_hash.
// A new random salt each time means two users with the same password still
// get different hashes.
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

// verifyPassword: true when `password` matches the stored hash.
// timingSafeEqual compares in constant time, so response timing does not
// reveal how much of the hash matched. Anything not in our format (e.g. a
// disabled account) simply never matches.
export async function verifyPassword(password, stored) {
  const [scheme, salt, hex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = await scryptAsync(String(password), salt, expected.length);
  return expected.length === KEY_LENGTH && timingSafeEqual(actual, expected);
}
