/* 密码学原语：WebCrypto SHA-1/256 + 手写 AES-128(加密向) + MD5
 *
 * 逐字节保留 nninebot 网页版（MIT：EVWD1337/NinebotDebug、
 * sunce66666666/Ninebot-BFG-Calibration）的原始行为。
 */

async function digest(name, data) {
  if (!globalThis.crypto || !crypto.subtle) {
    throw new Error("当前页面不是安全上下文，WebCrypto 不可用；请用 https 或 localhost 打开");
  }
  return new Uint8Array(await crypto.subtle.digest(name, data));
}

function sha1(data) {
  return digest("SHA-1", data);
}

function sha256(data) {
  return digest("SHA-256", data);
}

/* ------------------------------------------------------------------ */
/* AES-128 ECB encryption (single block)                               */
/* ------------------------------------------------------------------ */

const SBOX = new Uint8Array([
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
]);

const RCON = new Uint8Array([
  0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36,
]);

function xtime(value) {
  return ((value << 1) ^ (value & 0x80 ? 0x1b : 0)) & 0xff;
}

function aesExpandKey(key) {
  if (key.length !== 16) throw new Error("AES-128 key must be 16 bytes");
  const w = new Uint8Array(176);
  w.set(key);
  let offset = 16;
  let rconIndex = 0;
  const temp = new Uint8Array(4);
  while (offset < 176) {
    temp.set(w.subarray(offset - 4, offset));
    if (offset % 16 === 0) {
      const first = temp[0];
      temp[0] = SBOX[temp[1]] ^ RCON[rconIndex++];
      temp[1] = SBOX[temp[2]];
      temp[2] = SBOX[temp[3]];
      temp[3] = SBOX[first];
    }
    for (let i = 0; i < 4; i++) {
      w[offset] = w[offset - 16] ^ temp[i];
      offset++;
    }
  }
  return w;
}

function addRoundKey(state, roundKey, round) {
  const base = round * 16;
  for (let i = 0; i < 16; i++) state[i] ^= roundKey[base + i];
}

function subBytes(state) {
  for (let i = 0; i < 16; i++) state[i] = SBOX[state[i]];
}

function shiftRows(state) {
  // state is column-major: index = row + 4 * column
  for (let row = 1; row < 4; row++) {
    const values = [
      state[row],
      state[row + 4],
      state[row + 8],
      state[row + 12],
    ];
    for (let col = 0; col < 4; col++) {
      state[row + 4 * col] = values[(col + row) & 3];
    }
  }
}

function mixColumns(state) {
  for (let col = 0; col < 4; col++) {
    const i = col * 4;
    const a0 = state[i];
    const a1 = state[i + 1];
    const a2 = state[i + 2];
    const a3 = state[i + 3];
    const all = a0 ^ a1 ^ a2 ^ a3;
    state[i] = a0 ^ all ^ xtime(a0 ^ a1);
    state[i + 1] = a1 ^ all ^ xtime(a1 ^ a2);
    state[i + 2] = a2 ^ all ^ xtime(a2 ^ a3);
    state[i + 3] = a3 ^ all ^ xtime(a3 ^ a0);
  }
}

/**
 * Encrypt one 16-byte block with AES-128/ECB/NoPadding.
 * @param {Uint8Array} key 16-byte key
 * @param {Uint8Array} block 16-byte plaintext
 * @returns {Uint8Array} 16-byte ciphertext
 */
function aesEncryptBlockWithKeySchedule(roundKey, block) {
  if (block.length !== 16) throw new Error("AES block must be 16 bytes");
  const state = new Uint8Array(block);
  addRoundKey(state, roundKey, 0);
  for (let round = 1; round <= 10; round++) {
    subBytes(state);
    shiftRows(state);
    if (round !== 10) mixColumns(state);
    addRoundKey(state, roundKey, round);
  }
  return state;
}

function aesEncryptBlock(key, block) {
  if (block.length !== 16) throw new Error("AES block must be 16 bytes");
  return aesEncryptBlockWithKeySchedule(aesExpandKey(key), block);
}

/* ------------------------------------------------------------------ */
/* MD5 (needed by the TFT IAP BEGIN payload)                           */
/* ------------------------------------------------------------------ */

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

function rotl32(value, count) {
  return ((value << count) | (value >>> (32 - count))) >>> 0;
}

function md5(input) {
  const source = input instanceof Uint8Array ? input : new Uint8Array(input);
  const bitLength = source.length * 8;
  const paddedLength = (((source.length + 8) >>> 6) + 1) << 6;
  const padded = new Uint8Array(paddedLength);
  padded.set(source);
  padded[source.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLength; offset += 64) {
    const m = new Uint32Array(16);
    for (let i = 0; i < 16; i++) m[i] = view.getUint32(offset + i * 4, true);

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) & 15;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) & 15;
      }
      const tmp = d;
      d = c;
      c = b;
      const sum = (a + f + MD5_K[i] + m[g]) >>> 0;
      b = (b + rotl32(sum, MD5_SHIFTS[i])) >>> 0;
      a = tmp;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}
export {
  digest,
  sha1,
  sha256,
  SBOX,
  RCON,
  xtime,
  aesExpandKey,
  addRoundKey,
  subBytes,
  shiftRows,
  mixColumns,
  aesEncryptBlockWithKeySchedule,
  aesEncryptBlock,
  MD5_SHIFTS,
  MD5_K,
  rotl32,
  md5,
};
