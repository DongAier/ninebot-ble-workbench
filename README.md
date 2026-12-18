# 九号 BLE 认证调试与 BFG 整合工作台 (`ninebot-ble-workbench`)

基于 **Web Bluetooth + WebCrypto** 的纯原生静态网页工具（零构建依赖，支持直接部署 GitHub Pages 或本地 HTTP 打开），用于九号（Ninebot / Segway）电动车实车的 **Encryption2 蓝牙配对认证、BFG 计量模块标定、只读寄存器摸底与原始 BLE 字节流抓包**。

---

## 核心功能

1. **Encryption2 蓝牙配对与本地密钥管理**
   - 自动按九号常见 SN 前缀过滤（含实测 M95C+ MK2 `2QDB`）或扫描全部蓝牙设备；
   - 支持 `0x5B -> 0x5D × 3 -> 0x5C` 临时配对认证，密钥保存在当前浏览器 `localStorage`，二次连接免按键；
   - 内置 `N` 开头 SN 车辆安全提示与写入拦截保护。
2. **BFG 计量模块电压与容量标定 (`0x10`)**
   - 读取当前 Profile、标称电压（48V / 60V / 72V）、16 档容量（含 48V 档位 5 = `24.5 Ah`）、SOC 与 DIS `0x92 / 0x3D`；
   - 写入前二次确认 + 2.4 秒后自动回读一致性校验；
   - 支持导出/导入 JSON 配置备份。
3. **寄存器调试台 & 手工 `5A A5` 发帧（实车摸底工具）**
   - 支持向 `DIS (0x01)`、`BFG (0x10)`、`TFT (0x23)` 读取任意寄存器并自动解析 Hex / u16 LE / u32 LE / ASCII；
   - 提供「一键批量只读摸底」功能，快速探明新车型（如 M95C+ MK2 等）开放了哪些只读寄存器；
   - 支持发送手工 `5A A5` 明文帧（自动通过当前会话加密下发）及开关原始 `[tx] / [rx]` 抓包监视器。
4. **本地 `.bin` IAP 刷写区（高危，默认折叠锁定）**
   - 仓库内**不打包任何固件**，仅保留本地自选 `.bin` 刷写通道；必须显式勾选风险确认且完成认证后才解锁。

---

## 安全红线（必读）

> [!CAUTION]
> **严禁跨车型或跨板卡混刷固件！**
> 实车验证九号半彩组合屏（如 M95C+ MK2 / `AB.07.22.00.0012`）采用**双板卡架构**：右侧数字段码区为 **`DIS (0x01)`**，左侧 2.4 寸半彩小屏为 **`TFT (0x23)`**（且独立带 `NBNavi*` 导航蓝牙通道）。
> 1. 绝不可把其他车型的 `DIS (0x01)` 刷入本车；
> 2. **1.79 MB 级组合屏 TFT（Z019）与 4 MB 级全彩大屏 TFT** 不可混刷；
> 3. 绝大多数 STM32/GD32 仪表没有 A/B 分区自动回滚机制，刷错后通常需拆表使用 **ST-Link** 配合原厂完整底包救砖。

---

## 本地运行与 GitHub Pages 部署

- **本地运行**：由于 Web Bluetooth 与 WebCrypto 需要安全上下文（`localhost` / `127.0.0.1` / `https://`），在仓库根目录执行：
  ```bash
  python -m http.server 8789
  ```
  使用 Chrome 或 Edge 浏览器打开 `http://127.0.0.1:8789/` 即可使用（iOS 请使用支持 Web Bluetooth 的 **Bluefy** 浏览器）。
- **GitHub Pages**：将本仓库推送到 GitHub 后，在仓库 `Settings -> Pages` 选择 `main` 分支根目录即可直接生成在线 HTTPS 工具页面。

---

## 原作者与开源引用致谢

本项目整合与移植了以下优秀开源项目的核心协议与思路，全部遵循 **MIT License**：

| 项目名称 | 原作者 / 仓库 | 引用内容说明 |
| :--- | :--- | :--- |
| **NinebotDebug** | [EVWD1337/NinebotDebug](https://github.com/EVWD1337/NinebotDebug)（恶世） | 上游 Android BLE 协议栈、Encryption2 握手流程与 DIS/TFT IAP 刷写规范 |
| **NinebotDebug-web** | [yangslhappy/NinebotDebug-web](https://github.com/yangslhappy/NinebotDebug-web) | Web Bluetooth / TypeScript 协议移植实现（`protocol/` 目录逐字节遵循其行为） |
| **Ninebot-BFG-Calibration** | [sunce66666666/Ninebot-BFG-Calibration](https://github.com/sunce66666666/Ninebot-BFG-Calibration) | BFG 计量模块 16 档容量表与 0x10 寄存器标定逻辑 |
| **Ninebot-BFG** | [DongAier/Ninebot-BFG](https://github.com/DongAier/Ninebot-BFG) | 纯原生 JS BFG 电压/容量配置与安全校验思路 |
