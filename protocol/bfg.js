/* BFG 计量模块（电池容量档标定）
 *
 * 逐字节保留 nninebot 网页版（MIT：EVWD1337/NinebotDebug、
 * sunce66666666/Ninebot-BFG-Calibration）的原始行为。
 */

/* BFG metering-module profile helpers, ported from
 * sunce66666666/Ninebot-BFG-Calibration (MIT).
 */

const BFG_CORE_BY_INDEX = [
  20000, 10500, 18000, 36000,
  10500, 26000, 14000, 38000,
  13000, 22000, 39000, 45000,
  46000, 55000, 52000, 18000,
];

function bfgExpectedCore(profile) {
  const value = profile & 0xff;
  const voltageCode = value & 0x0f;
  const index = (value >> 4) & 0x0f;
  if (voltageCode < 0 || voltageCode > 2) return -1;
  if (index === 5 && voltageCode === 2) return 24500;
  return BFG_CORE_BY_INDEX[index];
}

function bfgNominalVoltage(profile) {
  const code = profile & 0x0f;
  if (code === 0) return 72;
  if (code === 1) return 60;
  if (code === 2) return 48;
  return -1;
}

function bfgVoltageLabel(code) {
  if (code === 0) return "72V";
  if (code === 1) return "60V";
  if (code === 2) return "48V";
  return "未知";
}

function bfgProfileForIndex(index, voltageCode) {
  return ((index & 0x0f) << 4) | (voltageCode & 0x0f);
}

function bfgVoltageCodeFor(nominal) {
  if (nominal === 72) return 0;
  if (nominal === 60) return 1;
  if (nominal === 48) return 2;
  return -1;
}

/** Unique effective capacities, sorted, with the first matching profile index. */
const BFG_CAPACITY_CHOICES = (() => {
  const byCapacity = new Map();
  for (let index = 0; index <= 0x0f; index++) {
    const capacity = BFG_CORE_BY_INDEX[index];
    if (!byCapacity.has(capacity)) byCapacity.set(capacity, index);
  }
  return [...byCapacity.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([mah, index]) => ({
      mah,
      index
    }));
})();

function bfgFormatCapacity(mah) {
  if (mah < 0) return "—";
  return `${(mah / 1000).toFixed(1)} Ah`;
}
export {
  BFG_CORE_BY_INDEX,
  bfgExpectedCore,
  bfgNominalVoltage,
  bfgVoltageLabel,
  bfgProfileForIndex,
  bfgVoltageCodeFor,
  BFG_CAPACITY_CHOICES,
  bfgFormatCapacity,
};
