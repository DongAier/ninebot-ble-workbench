/* Ninebot Encryption2：initial mask / 会话 CTR / 4 字节 MAC
 *
 * 逐字节保留 nninebot 网页版（MIT：EVWD1337/NinebotDebug、
 * sunce66666666/Ninebot-BFG-Calibration）的原始行为。
 */

import { asciiBytes, concat, hex } from './bytes.js';
import { aesEncryptBlock, aesEncryptBlockWithKeySchedule, aesExpandKey, digest, sha1 } from './crypto.js';
const APK_CONSTANT = hex("97CFB802844143DE56002B3B34780A5D");

function padded16(source) {
  const out = new Uint8Array(16);
  out.set(source.subarray(0, Math.min(source.length, 16)));
  return out;
}

function xorBytes(a, b) {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
  return out;
}

class Encryption2 {
  static async create(bluetoothName) {
    const instance = new Encryption2();
    const ascii = asciiBytes(bluetoothName);
    const first16 = new Uint8Array(16);
    first16.set(ascii.subarray(0, Math.min(16, ascii.length)));
    instance.first16 = first16;
    instance.fallbackPassword =
      ascii.length > 16 ? ascii.slice(ascii.length - 16) : first16.slice();
    const keyDigest = await sha1(concat(first16, APK_CONSTANT));
    instance.initialMask = aesEncryptBlock(keyDigest.subarray(0, 16), APK_CONSTANT);
    return instance;
  }

  constructor() {
    this.first16 = null;
    this.fallbackPassword = null;
    this.initialMask = null;
    this.sessionKey = null;
    this.sessionSchedule = null;
    this.authParameter = null;
  }

  async establish(password16, auth16) {
    if (!password16 || password16.length !== 16) throw new Error("password must be 16 bytes");
    if (!auth16 || auth16.length !== 16) throw new Error("auth parameter must be 16 bytes");
    const digest = await sha1(concat(password16, auth16));
    this.sessionKey = digest.subarray(0, 16);
    this.sessionSchedule = aesExpandKey(this.sessionKey);
    this.authParameter = new Uint8Array(auth16);
  }

  async establishPairing(auth16) {
    await this.establish(this.fallbackPassword, auth16);
  }

  encryptInitial(plainFrame) {
    this.requireInitial();
    if (plainFrame.length < 3) throw new Error("frame too short");
    const bodyLength = plainFrame.length - 3;
    const out = new Uint8Array(plainFrame.length + 6);
    out[0] = plainFrame[0];
    out[1] = plainFrame[1];
    out[2] = plainFrame[2];
    let sum = 0;
    for (let i = 3; i < plainFrame.length; i++) {
      const value = plainFrame[i];
      out[i] = value ^ this.initialMask[(i - 3) & 15];
      sum = (sum + value) & 0xffff;
    }
    const complemented = (~sum) & 0xffff;
    out[3 + bodyLength] = 0;
    out[4 + bodyLength] = 0;
    out[5 + bodyLength] = complemented & 0xff;
    out[6 + bodyLength] = (complemented >>> 8) & 0xff;
    out[7 + bodyLength] = 0;
    out[8 + bodyLength] = 0;
    return out;
  }

  decryptInitial(wireFrame) {
    this.requireInitial();
    if (wireFrame.length < 9) throw new Error("initial frame too short");
    const plain = new Uint8Array(wireFrame.length - 6);
    plain.set(wireFrame.subarray(0, plain.length));
    for (let i = 3; i < plain.length; i++) {
      plain[i] ^= this.initialMask[(i - 3) & 15];
    }
    return plain;
  }

  async encryptFrame(counter, plainFrame) {
    this.requireSession();
    if (plainFrame.length < 3) throw new Error("frame too short");
    if (counter < 1 || counter > 0xffff) throw new Error("counter out of range");
    const body = await this.counterXor(counter, plainFrame.subarray(3));
    const mac = await this.mac(counter, plainFrame);
    const out = new Uint8Array(plainFrame.length + 6);
    out.set(plainFrame.subarray(0, 3));
    out.set(body, 3);
    out.set(mac, plainFrame.length);
    out[plainFrame.length + 4] = (counter >>> 8) & 0xff;
    out[plainFrame.length + 5] = counter & 0xff;
    return out;
  }

  async decryptFrame(wireFrame) {
    this.requireSession();
    if (wireFrame.length < 9) throw new Error("frame too short");
    const counter =
      ((wireFrame[wireFrame.length - 2] & 0xff) << 8) |
      (wireFrame[wireFrame.length - 1] & 0xff);
    const body = await this.counterXor(
      counter,
      wireFrame.subarray(3, wireFrame.length - 6)
    );
    const plain = new Uint8Array(wireFrame.length - 6);
    plain.set(wireFrame.subarray(0, 3));
    plain.set(body, 3);
    const expectedMac = await this.mac(counter, plain);
    let valid = true;
    for (let i = 0; i < 4; i++) {
      valid = valid && expectedMac[i] === wireFrame[wireFrame.length - 6 + i];
    }
    return {
      counter,
      valid,
      plain
    };
  }

  async counterXor(counter, body) {
    const nonce = this.nonce(counter);
    const out = new Uint8Array(body.length);
    let blockIndex = 1;
    for (let offset = 0; offset < body.length; offset += 16, blockIndex++) {
      const block = new Uint8Array(16);
      block[0] = 1;
      block.set(nonce, 1);
      block[15] = blockIndex & 0xff;
      const mask = aesEncryptBlockWithKeySchedule(this.sessionSchedule, block);
      const count = Math.min(16, body.length - offset);
      for (let i = 0; i < count; i++) {
        out[offset + i] = body[offset + i] ^ mask[i];
      }
    }
    return out;
  }

  async mac(counter, plainFrame) {
    const nonce = this.nonce(counter);
    const block = new Uint8Array(16);
    block[0] = 0x59;
    block.set(nonce, 1);
    block[15] = plainFrame.length - 3;
    let state = aesEncryptBlockWithKeySchedule(this.sessionSchedule, block);

    const header = plainFrame.subarray(0, 3);
    state = aesEncryptBlockWithKeySchedule(this.sessionSchedule, xorBytes(state, padded16(header)));
    for (let offset = 3; offset < plainFrame.length; offset += 16) {
      const bodyBlock = new Uint8Array(16);
      const length = Math.min(16, plainFrame.length - offset);
      bodyBlock.set(plainFrame.subarray(offset, offset + length));
      state = aesEncryptBlockWithKeySchedule(this.sessionSchedule, xorBytes(state, bodyBlock));
    }

    block[0] = 1;
    block[15] = 0;
    const mask = aesEncryptBlockWithKeySchedule(this.sessionSchedule, block);
    const tag = new Uint8Array(4);
    for (let i = 0; i < 4; i++) tag[i] = state[i] ^ mask[i];
    return tag;
  }

  nonce(counter) {
    const nonce = new Uint8Array(13);
    nonce[2] = (counter >>> 8) & 0xff;
    nonce[3] = counter & 0xff;
    nonce.set(this.authParameter.subarray(0, 8), 4);
    return nonce;
  }

  requireInitial() {
    if (!this.initialMask) throw new Error("Encryption2 尚未初始化");
  }

  requireSession() {
    if (!this.sessionKey || !this.authParameter) {
      throw new Error("Encryption2 会话尚未建立");
    }
  }
}
export {
  APK_CONSTANT,
  padded16,
  xorBytes,
  Encryption2,
};
