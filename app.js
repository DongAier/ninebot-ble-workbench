/**
 * 九号 BLE 认证调试与 BFG 整合工作台主逻辑
 * 协议层移植自 EVWD1337/NinebotDebug、yangslhappy/NinebotDebug-web、
 * sunce66666666/Ninebot-BFG-Calibration 与 DongAier/Ninebot-BFG（MIT License）
 */
import { NinebotBleClient } from './protocol/client.js';
import {
  BFG_CORE_BY_INDEX,
  bfgExpectedCore,
  bfgFormatCapacity,
  bfgNominalVoltage,
  bfgProfileForIndex,
  bfgVoltageCodeFor,
  bfgVoltageLabel
} from './protocol/bfg.js';
import {
  DIS_BOARD_ID,
  TFT_BOARD_ID,
  UUID_SERVICE_NINEBOT,
  UUID_SERVICE_NORDIC,
  calculateIapCrc
} from './protocol/constants.js';
import { md5, sha256 } from './protocol/crypto.js';
import { Encryption2 } from './protocol/encryption2.js';
import { hex, toHex } from './protocol/bytes.js';

// 常见九号车型蓝牙广播 SN 前缀列表（含实测 M95C+ MK2 前缀 2QDB）
const NINEBOT_SN_PREFIXES = [
  '2QDB', '2PDE', '2PDA', '0WDA', '2PDD', '2VDA',
  '1RDA', '1RDF', 'N4DE', 'N4DI', '1PDB',
  '0KDK', '0MDA', '26DA', '36DB', '36DC',
  '3QDB', '4LDA', '4LDB', '2HDC'
];

const $ = (id) => document.getElementById(id);

let currentIdentity = null;
let currentBfgState = null;
let selectedFirmwareBytes = null;
let selectedFirmwareName = '';

function appendLog(msg) {
  const logEl = $('logView');
  if (!logEl) return;
  const d = new Date();
  const ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  logEl.textContent += `[${ts}] ${msg}\n`;
  logEl.scrollTop = logEl.scrollHeight;
}

function keyStorageName(serial) {
  return `ninebot_ble_key_${serial}`;
}

function formatHexSpaced(bytes) {
  return Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

function formatVersion(val) {
  if (val == null) return '—';
  return `${(val >> 8) & 0x0f}.${(val >> 4) & 0x0f}.${val & 0x0f} (0x${val.toString(16).toUpperCase()})`;
}

function parseHexByte(str, fallback = 0x3d) {
  const cleaned = String(str || '').trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{1,2}$/.test(cleaned)) return fallback;
  return parseInt(cleaned, 16) & 0xff;
}

// 初始化 BLE 客户端实例
const client = new NinebotBleClient({
  onLog: (m) => appendLog(m),
  onStatus: (s) => {
    $('txtStatus').textContent = s;
  },
  onIdentity: (identity) => {
    currentIdentity = identity;
    $('txtSerial').textContent = identity.serial;
    $('snWarningBanner').style.display = identity.serial.startsWith('N') ? 'block' : 'none';
    const saved = localStorage.getItem(keyStorageName(identity.serial));
    $('txtKeyStatus').textContent = saved
      ? `本机已存密钥 (${saved.slice(0, 6)}...)`
      : identity.savedKey
        ? '车辆已有配对记录（本机无密钥，请点临时配对）'
        : '尚未配对';
    refreshButtons();
  },
  onAuthenticated: () => {
    appendLog('Encryption2 会话认证通过，可执行读取与调试操作。');
    $('connBadge').textContent = '已认证';
    $('connBadge').className = 'badge badge-ok';
    refreshButtons();
  },
  onDisconnected: (reason) => {
    appendLog(`连接已断开：${reason}`);
    $('txtStatus').textContent = reason;
    $('connBadge').textContent = '未连接';
    $('connBadge').className = 'badge badge-idle';
    currentIdentity = null;
    currentBfgState = null;
    refreshButtons();
  }
});

function refreshButtons() {
  const connected = Boolean(client.server && client.server.connected);
  const authed = Boolean(client.authenticated);
  const serial = currentIdentity?.serial || '';
  const hasSavedKey = serial ? Boolean(localStorage.getItem(keyStorageName(serial))) : false;

  $('btnConnect').disabled = connected;
  $('btnDisconnect').disabled = !connected;
  $('btnPair').disabled = !connected || authed;
  $('btnLogin').disabled = !connected || authed || !hasSavedKey;

  document.querySelectorAll('.requires-auth').forEach((btn) => {
    btn.disabled = !authed;
  });

  const canFlash =
    authed &&
    selectedFirmwareBytes &&
    selectedFirmwareBytes.length > 0 &&
    $('chkFlashConfirm').checked;
  $('btnFlashFirmware').disabled = !canFlash;
}

// 初始化 16 档 BFG 容量选项
function populateBfgIndexes() {
  const sel = $('selBfgIndex');
  const vCode = Number($('selBfgVoltage').value);
  const prevVal = sel.value || '5';
  sel.innerHTML = '';
  for (let idx = 0; idx <= 0x0f; idx++) {
    const mah = idx === 5 && vCode === 2 ? 24500 : BFG_CORE_BY_INDEX[idx];
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `0x${idx.toString(16).toUpperCase()} — ${(mah / 1000).toFixed(1)} Ah`;
    sel.appendChild(opt);
  }
  sel.value = prevVal;
}

function updateBfgUI(state) {
  currentBfgState = state;
  if (!state) return;
  const pHex = `0x${state.profile.toString(16).toUpperCase().padStart(2, '0')}`;
  const volt = bfgNominalVoltage(state.profile);
  const capMah = bfgExpectedCore(state.profile);
  $('bfgProfile').textContent = pHex;
  $('bfgVoltCap').textContent = `${volt > 0 ? `${volt}V` : '未知'} / ${bfgFormatCapacity(capMah)}`;
  $('bfgSocCap').textContent = `${state.soc}% / ${state.capacity} mAh`;
  $('bfgDisInfo').textContent = `0x${(state.voltageConfig ?? 0).toString(16).toUpperCase()} / ${formatVersion(state.meterVersion)}`;

  const vCode = bfgVoltageCodeFor(volt);
  if (vCode >= 0) {
    $('selBfgVoltage').value = String(vCode);
    populateBfgIndexes();
  }
  $('selBfgIndex').value = String((state.profile >> 4) & 0x0f);
}

// 连接、配对、登录、断开
async function handleConnect() {
  try {
    const showAll = $('chkAllBle').checked;
    const reqOptions = showAll
      ? null
      : {
          filters: NINEBOT_SN_PREFIXES.map((prefix) => ({ namePrefix: prefix })),
          optionalServices: [UUID_SERVICE_NORDIC, UUID_SERVICE_NINEBOT]
        };
    $('connBadge').textContent = '连接中…';
    $('connBadge').className = 'badge badge-warn';
    const identity = await client.connect('', null, reqOptions);
    $('txtDeviceName').textContent = client.deviceName || '—';
    $('connBadge').textContent = '已连接(待认证)';
    $('connBadge').className = 'badge badge-warn';
    appendLog(`识别车辆成功，SN=${identity.serial}`);
    refreshButtons();
  } catch (err) {
    appendLog(`连接失败：${err.message}`);
    $('connBadge').textContent = '未连接';
    $('connBadge').className = 'badge badge-bad';
    refreshButtons();
  }
}

async function handlePair() {
  try {
    const secret16 = await client.pair();
    const hexKey = toHex(secret16);
    if (currentIdentity?.serial) {
      localStorage.setItem(keyStorageName(currentIdentity.serial), hexKey);
      $('txtKeyStatus').textContent = `本机已存密钥 (${hexKey.slice(0, 6)}...)`;
    }
    appendLog(`临时配对成功，会话密钥已存入本机浏览器 (${currentIdentity?.serial || ''})。`);
  } catch (err) {
    appendLog(`临时配对失败：${err.message}`);
  } finally {
    refreshButtons();
  }
}

async function handleLogin() {
  try {
    const serial = currentIdentity?.serial;
    if (!serial) throw new Error('尚未获取到车辆 SN');
    const savedHex = localStorage.getItem(keyStorageName(serial));
    if (!savedHex) throw new Error('本机未找到该车保存的密钥，请改用「临时配对认证」');
    await client.login(hex(savedHex));
  } catch (err) {
    appendLog(`密钥认证失败：${err.message}`);
  } finally {
    refreshButtons();
  }
}

// BFG 读取、写入、导出与导入
async function handleReadBfg() {
  try {
    const st = await client.readBfgState();
    updateBfgUI(st);
    appendLog(
      `BFG 读取成功：profile=0x${st.profile.toString(16).toUpperCase().padStart(2, '0')} (${bfgVoltageLabel(st.profile & 0x0f)}, ${bfgFormatCapacity(bfgExpectedCore(st.profile))}) SOC=${st.soc}%`
    );
  } catch (err) {
    appendLog(`读取 BFG 失败：${err.message}`);
  }
}

async function handleWriteBfg() {
  try {
    const serial = currentIdentity?.serial || '';
    if (serial.startsWith('N')) {
      const ok = window.confirm(
        `安全拦截：车辆 SN (${serial}) 以 N 开头，修改计量模块可能存在异常风险！\n确定仍要继续写入吗？`
      );
      if (!ok) {
        appendLog('已取消 N 开头 SN 车辆的 BFG 写入。');
        return;
      }
    }
    const vCode = Number($('selBfgVoltage').value);
    const idx = Number($('selBfgIndex').value);
    const target = bfgProfileForIndex(idx, vCode);
    const mah = bfgExpectedCore(target);
    const confirmMsg = `确认写入 BFG 计量模块配置：\n目标 Profile：0x${target.toString(16).toUpperCase().padStart(2, '0')}\n电压：${bfgVoltageLabel(vCode)}\n容量：${bfgFormatCapacity(mah)}`;
    if (!window.confirm(confirmMsg)) return;

    appendLog(`正在写入 BFG Profile 0x${target.toString(16).toUpperCase().padStart(2, '0')}，等待 2.4 秒回读校验…`);
    await client.writeBfgProfile(target);
    appendLog('BFG 写入并回读验证一致！正在刷新完整状态…');
    await handleReadBfg();
  } catch (err) {
    appendLog(`BFG 写入失败：${err.message}`);
  }
}

function handleExportBfg() {
  if (!currentBfgState && !currentIdentity) {
    appendLog('提示：当前未读取到实车 BFG 状态，将仅导出当前下拉框配置。');
  }
  const vCode = Number($('selBfgVoltage').value);
  const idx = Number($('selBfgIndex').value);
  const target = bfgProfileForIndex(idx, vCode);
  const payload = {
    tool: 'ninebot-ble-workbench',
    serial: currentIdentity?.serial || 'UNKNOWN',
    profile: currentBfgState?.profile ?? target,
    voltageLabel: bfgVoltageLabel((currentBfgState?.profile ?? target) & 0x0f),
    capacityText: bfgFormatCapacity(bfgExpectedCore(currentBfgState?.profile ?? target)),
    savedAt: new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `bfg_backup_${payload.serial}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function handleImportBfg(file) {
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    if (typeof obj.profile !== 'number' || obj.profile < 0 || obj.profile > 255) {
      throw new Error('备份文件缺少有效的 profile 数值');
    }
    const vCode = obj.profile & 0x0f;
    const idx = (obj.profile >> 4) & 0x0f;
    if (vCode <= 2) $('selBfgVoltage').value = String(vCode);
    populateBfgIndexes();
    $('selBfgIndex').value = String(idx);
    appendLog(`已从备份载入配置：SN=${obj.serial || '-'}，Profile=0x${obj.profile.toString(16).toUpperCase().padStart(2, '0')}（尚未写入车辆）。`);
  } catch (err) {
    appendLog(`解析 BFG 备份失败：${err.message}`);
  }
}

// 寄存器读取与摸底
function decodeRegisterBytes(bytes) {
  const hexStr = formatHexSpaced(bytes);
  const parts = [`HEX: ${hexStr}`];
  if (bytes.length >= 2) {
    const u16 = bytes[0] | (bytes[1] << 8);
    parts.push(`u16_LE: ${u16} (0x${u16.toString(16).toUpperCase()})`);
  }
  if (bytes.length >= 4) {
    const u32 = (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0;
    parts.push(`u32_LE: ${u32}`);
  }
  const ascii = Array.from(bytes, (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');
  parts.push(`ASCII: "${ascii}"`);
  return parts.join('  |  ');
}

async function handleReadRegister() {
  try {
    const mod = parseHexByte($('selRegModule').value, 0x01);
    const addr = parseHexByte($('inRegAddr').value, 0x3d);
    const len = Math.max(1, Math.min(32, Number($('inRegLen').value) || 2));
    const data = await client.readRegister(mod, addr, len);
    const line = `[0x${mod.toString(16).toUpperCase().padStart(2, '0')} : 0x${addr.toString(16).toUpperCase().padStart(2, '0')} (${len}B)] ${decodeRegisterBytes(data)}`;
    $('regResultBox').textContent = line;
    appendLog(`读取寄存器成功 ${line}`);
  } catch (err) {
    $('regResultBox').textContent = `读取失败：${err.message}`;
    appendLog(`读取寄存器失败：${err.message}`);
  }
}

async function handleProbeCommon() {
  const targets = [
    { name: '仪表 SN (DIS 0x10)', mod: 0x01, idx: 0x10, len: 14 },
    { name: '仪表固件版本 (DIS 0x1A)', mod: 0x01, idx: 0x1a, len: 2 },
    { name: '计量版本 (DIS 0x3D)', mod: 0x01, idx: 0x3d, len: 2 },
    { name: '仪表电压配置 (DIS 0x92)', mod: 0x01, idx: 0x92, len: 2 },
    { name: 'BFG Profile (BFG 0x00)', mod: 0x10, idx: 0x00, len: 1 },
    { name: 'BFG SOC (BFG 0x02)', mod: 0x10, idx: 0x02, len: 1 },
    { name: 'BFG 容量 (BFG 0x1C)', mod: 0x10, idx: 0x1c, len: 2 },
    { name: '左侧彩屏版本/状态 (TFT 0x23:0x1A)', mod: 0x23, idx: 0x1a, len: 2 },
    { name: '左侧彩屏信息 (TFT 0x23:0x10)', mod: 0x23, idx: 0x10, len: 14 }
  ];
  const lines = ['=== 开始只读摸底探测 ==='];
  for (const t of targets) {
    if (!client.server || !client.server.connected || !client.authenticated) {
      lines.push(`⚠ 连接已断开（通常因上一项寄存器超时无应答触发保护），跳过后续项。`);
      $('regResultBox').textContent = lines.join('\n');
      break;
    }
    try {
      const data = await client.readRegister(t.mod, t.idx, t.len);
      lines.push(`✔ ${t.name}: ${decodeRegisterBytes(data)}`);
    } catch (err) {
      lines.push(`✘ ${t.name}: 跳过 (${err.message})`);
    }
    $('regResultBox').textContent = lines.join('\n');
  }
  appendLog('批量只读摸底完成，结果已显示在调试台结果框。');
}

async function handleSendRaw() {
  try {
    const raw = hex($('inRawFrame').value);
    if (raw.length < 7 || raw[0] !== 0x5a || raw[1] !== 0xa5) {
      throw new Error('请输入以 5A A5 开头且至少 7 字节的合法明文帧');
    }
    await client.sendRawPlain(raw);
    appendLog(`已发送加密封装明文帧：${formatHexSpaced(raw)}`);
  } catch (err) {
    appendLog(`发送手工帧失败：${err.message}`);
  }
}

// 本地固件选择与高危 IAP 刷写
async function handleSelectFirmware(file) {
  selectedFirmwareBytes = null;
  selectedFirmwareName = '';
  if (!file) {
    $('fwMetaBox').textContent = '尚未选择本地固件文件。';
    refreshButtons();
    return;
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = await sha256(bytes);
  const crc = calculateIapCrc(bytes);
  selectedFirmwareBytes = bytes;
  selectedFirmwareName = file.name;
  $('fwMetaBox').textContent =
    `文件名：${file.name}\n大小：${bytes.length} B\nIAP CRC32：0x${crc.toString(16).toUpperCase().padStart(8, '0')}\nSHA-256：${toHex(digest).toUpperCase()}`;
  refreshButtons();
}

async function handleFlashFirmware() {
  if (!selectedFirmwareBytes || !$('chkFlashConfirm').checked) return;
  const boardId = parseHexByte($('selFlashBoard').value, DIS_BOARD_ID);
  const boardLabel = boardId === TFT_BOARD_ID ? 'TFT 彩屏 (0x23)' : 'DIS 仪表 (0x01)';
  const ok = window.confirm(
    `最终确认：即将向【${boardLabel}】刷入本地固件「${selectedFirmwareName}」(${selectedFirmwareBytes.length} 字节)！\n刷写期间切勿断电或离开蓝牙范围，确认继续？`
  );
  if (!ok) return;

  $('flashProgressWrap').style.display = 'flex';
  $('flashProgressFill').style.width = '0%';
  $('flashProgressText').textContent = '0%';

  try {
    await client.flash(boardId, selectedFirmwareBytes, {
      onStage: (msg) => appendLog(`[IAP] ${msg}`),
      onProgress: (pct) => {
        $('flashProgressFill').style.width = `${pct}%`;
        $('flashProgressText').textContent = `${pct}%`;
      }
    });
    appendLog('IAP 刷写流程已完成。');
  } catch (err) {
    appendLog(`IAP 刷写异常中止：${err.message}`);
  } finally {
    refreshButtons();
  }
}

// 无实车协议层离线自检（验证 Encryption2 / SHA / MD5 / IAP CRC / BFG 表）
async function runSelfTest() {
  appendLog('=== 开始协议层离线自检 ===');
  try {
    // 1. Encryption2 Initial 阶段往返校验
    const enc = await Encryption2.create('2PDA2501A00001');
    const plainInit = hex('5AA5003E045B00');
    const wireInit = enc.encryptInitial(plainInit);
    const decInit = enc.decryptInitial(wireInit);
    if (toHex(decInit) !== toHex(plainInit)) {
      throw new Error('Encryption2 Initial 加解密往返不一致');
    }
    appendLog('✔ Encryption2 Initial (0x5B) 异或掩码与校验和往返正常');

    // 2. Encryption2 会话 AES-CTR + CBC-MAC 往返校验
    const key16 = hex('00112233445566778899AABBCCDDEEFF');
    const authParam = hex('102030405060708090A0B0C0D0E0F000');
    await enc.establish(key16, authParam);
    const plainSes = hex('5AA5013E10010001');
    const wireSes = await enc.encryptFrame(5, plainSes);
    const decSes = await enc.decryptFrame(wireSes);
    if (!decSes.valid || decSes.counter !== 5 || toHex(decSes.plain) !== toHex(plainSes)) {
      throw new Error('Encryption2 会话 AES-CTR / CBC-MAC 校验失败');
    }
    appendLog('✔ Encryption2 会话 AES-128-CTR + 4B CBC-MAC 往返验证通过');

    // 3. BFG 容量表与特殊档位 0x52 (48V 24.5Ah)
    if (bfgExpectedCore(0x52) !== 24500 || bfgExpectedCore(0x50) !== 26000) {
      throw new Error('BFG 容量映射表校验异常');
    }
    appendLog('✔ BFG 容量表校验通过（0x52=24.5Ah，0x50=26.0Ah）');

    // 4. IAP CRC 与 MD5 / SHA-256
    const sample = new Uint8Array([1, 2, 3, 4]);
    const crc = calculateIapCrc(sample);
    const m = md5(sample);
    const s = await sha256(sample);
    if (crc !== 0xfffffff5 || m.length !== 16 || s.length !== 32) {
      throw new Error('CRC/MD5/SHA-256 基础原语校验失败');
    }
    appendLog(`✔ IAP CRC32 (0x${crc.toString(16).toUpperCase()})、MD5、SHA-256 原语全部通过`);
    appendLog('=== 协议层自检全部 PASS ===');
  } catch (err) {
    appendLog(`✘ 自检失败：${err.message}`);
  }
}

// 启动绑定
document.addEventListener('DOMContentLoaded', () => {
  // 检查 Web Bluetooth 可用性
  const envBadge = $('bleEnvBadge');
  if (navigator.bluetooth) {
    envBadge.textContent = 'Web Bluetooth 就绪';
    envBadge.className = 'badge badge-ok';
  } else {
    envBadge.textContent = '当前浏览器不支持 Web Bluetooth';
    envBadge.className = 'badge badge-bad';
    appendLog('提示：当前环境未提供 navigator.bluetooth，请使用 HTTPS / localhost 下的 Chrome、Edge 或 iOS Bluefy。');
  }

  populateBfgIndexes();
  client.debugCaptureBle = $('chkCaptureRaw').checked;

  $('selBfgVoltage').addEventListener('change', populateBfgIndexes);
  $('chkCaptureRaw').addEventListener('change', () => {
    client.debugCaptureBle = $('chkCaptureRaw').checked;
  });

  $('btnConnect').addEventListener('click', handleConnect);
  $('btnPair').addEventListener('click', handlePair);
  $('btnLogin').addEventListener('click', handleLogin);
  $('btnDisconnect').addEventListener('click', () => client.disconnect('用户主动断开'));
  $('btnClearKey').addEventListener('click', () => {
    if (currentIdentity?.serial) {
      localStorage.removeItem(keyStorageName(currentIdentity.serial));
      $('txtKeyStatus').textContent = '本机密钥已清除';
      appendLog(`已清除 ${currentIdentity.serial} 在本机的配对密钥。`);
    } else {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('ninebot_ble_key_'))
        .forEach((k) => localStorage.removeItem(k));
      appendLog('已清除本机保存的全部九号车辆配对密钥。');
    }
    refreshButtons();
  });

  $('btnReadBfg').addEventListener('click', handleReadBfg);
  $('btnWriteBfg').addEventListener('click', handleWriteBfg);
  $('btnExportBfg').addEventListener('click', handleExportBfg);
  $('fileImportBfg').addEventListener('change', (e) => handleImportBfg(e.target.files[0]));

  $('btnReadReg').addEventListener('click', handleReadRegister);
  $('btnProbeCommon').addEventListener('click', handleProbeCommon);
  $('btnSendRaw').addEventListener('click', handleSendRaw);

  $('fileFirmware').addEventListener('change', (e) => handleSelectFirmware(e.target.files[0]));
  $('chkFlashConfirm').addEventListener('change', refreshButtons);
  $('btnFlashFirmware').addEventListener('click', handleFlashFirmware);

  $('btnSelfTest').addEventListener('click', runSelfTest);
  $('btnClearLog').addEventListener('click', () => {
    $('logView').textContent = '';
  });
  $('btnExportLog').addEventListener('click', () => {
    const blob = new Blob([$('logView').textContent], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ninebot_ble_log_${Date.now()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  refreshButtons();
  appendLog('工作台初始化完成（已支持 2QDB 等九号车型前缀筛选）。可点击「运行协议层自检」或「连接车辆」。');
});
