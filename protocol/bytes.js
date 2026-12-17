/* 字节工具（原页面 §1）
 *
 * 逐字节保留 nninebot 网页版（MIT：EVWD1337/NinebotDebug、
 * sunce66666666/Ninebot-BFG-Calibration）的原始行为。
 */

function concat(...parts) {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function hex(value) {
  const clean = value.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length % 2 !== 0) throw new Error("hex string has odd length");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toHex(bytes) {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

function equalBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++)
    if (a[i] !== b[i]) return false;
  return true;
}

function readU16LE(bytes, offset = 0) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readI32LE(bytes, offset = 0) {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  );
}

function writeU32LE(bytes, offset, value) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function u32le(value) {
  const out = new Uint8Array(4);
  writeU32LE(out, 0, value);
  return out;
}

function asciiBytes(value) {
  const text = value == null ? "" : String(value);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i] = code <= 0x7f ? code : 0x3f; // '?'
  }
  return out;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBytes(length) {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}
export {
  concat,
  hex,
  toHex,
  equalBytes,
  readU16LE,
  readI32LE,
  writeU32LE,
  u32le,
  asciiBytes,
  sleep,
  randomBytes,
};
