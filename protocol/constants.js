/* 协议常量：UUID / 板号 / 命令码 / 超时与分片长度
 *
 * 逐字节保留 nninebot 网页版（MIT：EVWD1337/NinebotDebug、
 * sunce66666666/Ninebot-BFG-Calibration）的原始行为。
 */

/** Sum of bytes, complemented (32-bit), as used by the DIS IAP CRC. */
function calculateIapCrc(data) {
  let sum = 0;
  for (const byte of data) sum = (sum + byte) >>> 0;
  return (~sum) >>> 0;
}

/*
 * Ninebot Web — Web Bluetooth transport
 *
 * Ported from the MIT-licensed NinebotDebug project:
 *   VehicleBleClient.java
 *
 * The GATT layout and every protocol frame are kept byte-for-byte compatible.
 */

const UUID_SERVICE_NORDIC = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const UUID_TX_NORDIC = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
const UUID_RX_NORDIC = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
const UUID_SERVICE_NINEBOT = "6e400001-0000-0000-006e-696e65626f74";
const UUID_TX_NINEBOT = "6e400002-0000-0000-006e-696e65626f74";
const UUID_RX_NINEBOT = "6e400003-0000-0000-006e-696e65626f74";

const DIS_BOARD_ID = 0x01;
const TFT_BOARD_ID = 0x23;
const PROTOCOL2_BT_ID = 0x3e;
const CMD_IAP_BEGIN = 7;
const CMD_IAP_WRITE = 8;
const CMD_IAP_CRC = 9;
const CMD_IAP_RESET = 10;
const CMD_WRITE_NR = 3;
const DIS_HANDLE_RGB1_INDEX = 142;
const DIS_HANDLE_RGB2_INDEX = 157;
const DIS_IAP_LENGTH = 128;
const TFT_IAP_LENGTH = 128;
const TFT_SMALL_PACKET_INTERVAL_MS = 10;
const DIS_BEGIN_TIMEOUT_MS = 3000;
const DIS_WRITE_TIMEOUT_MS = 5000;
const DIS_CRC_TIMEOUT_MS = 5000;
const TFT_BEGIN_TIMEOUT_MS = 5000;
const TFT_WRITE_TIMEOUT_MS = 5000;
const TFT_CRC_TIMEOUT_MS = 5000;
const IAP_RESET_SETTLE_MS = 1500;
const HANDLE_RGB_WRITE_INTERVAL_MS = 120;
const HANDLE_RGB_GATT_WAIT_MS = 250;
export {
  calculateIapCrc,
  UUID_SERVICE_NORDIC,
  UUID_TX_NORDIC,
  UUID_RX_NORDIC,
  UUID_SERVICE_NINEBOT,
  UUID_TX_NINEBOT,
  UUID_RX_NINEBOT,
  DIS_BOARD_ID,
  TFT_BOARD_ID,
  PROTOCOL2_BT_ID,
  CMD_IAP_BEGIN,
  CMD_IAP_WRITE,
  CMD_IAP_CRC,
  CMD_IAP_RESET,
  CMD_WRITE_NR,
  DIS_HANDLE_RGB1_INDEX,
  DIS_HANDLE_RGB2_INDEX,
  DIS_IAP_LENGTH,
  TFT_IAP_LENGTH,
  TFT_SMALL_PACKET_INTERVAL_MS,
  DIS_BEGIN_TIMEOUT_MS,
  DIS_WRITE_TIMEOUT_MS,
  DIS_CRC_TIMEOUT_MS,
  TFT_BEGIN_TIMEOUT_MS,
  TFT_WRITE_TIMEOUT_MS,
  TFT_CRC_TIMEOUT_MS,
  IAP_RESET_SETTLE_MS,
  HANDLE_RGB_WRITE_INTERVAL_MS,
  HANDLE_RGB_GATT_WAIT_MS,
};
