import crypto from 'node:crypto';

// Bảng ký tự cho mã khôi phục: bỏ I, O, 0, 1 để tránh nhầm khi đọc/chép tay.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

// Mã khôi phục dạng ABCD-EFGH-JKLM-NPQR (16 ký tự x 5 bit = 80 bit ngẫu nhiên).
export function generateRecoveryCode() {
  let raw = '';
  for (let i = 0; i < 16; i++) raw += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return raw.match(/.{4}/g).join('-');
}

export function normalizeRecoveryCode(input) {
  return String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(code) {
  return sha256('recovery:' + normalizeRecoveryCode(code));
}

// Mật khẩu quản trị: scrypt (có sẵn trong Node) + salt riêng.
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}
