<div align="center">

<img src="../../src/renderer/static/assets/logo.svg" width="72" alt="Holdsight" />

# Holdsight

**免费开源的加密货币资产追踪器,支持 Windows、macOS 和 Linux。隐私优先、只读、无需账户、无任何追踪。**

[English](../../README.md) · [中文](README.zh-CN.md) · [हिन्दी](README.hi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Türkçe](README.tr.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [Українська](README.uk.md) · [فارسی](README.fa.md)

</div>

<img src="../img/portfolio.png" alt="Holdsight" width="900" />

## Holdsight

Holdsight 是一款**只读(观察钱包)的加密资产追踪桌面应用**。粘贴**公开钱包地址**或 **ENS 域名**,应用会读取公开区块链,在一个界面中显示你的余额、质押资产、盈亏、价格历史和最近交易,并按你选择的法币计价。它从不索取私钥或助记词,**无法转移你的资产**;没有账户、没有云端、没有数据统计,所有数据都加密保存在你的电脑上。

## 功能

- 支持 16 个网络:比特币、以太坊、Solana、TRON,以及 BNB Chain、Base、Arbitrum、Optimism、Polygon 等 EVM 网络
- 交易所与手动持仓:输入数量即可,自动获取实时价格(77 种主流币),无需交易所 API 密钥
- 盈亏:填写平均买入价,查看每种币和整个组合的盈亏金额与百分比
- 质押资产识别(stETH、rETH、JitoSOL 等)
- 价格提醒和钱包到账/转出的桌面通知,可驻留系统托盘
- 7 天 / 30 天 / 90 天 / 全部的资产价值历史
- 隐藏余额、PIN 锁、深色与浅色主题;垃圾空投与"地址投毒"零值转账默认隐藏
- 密码加密备份(AES-256);导出 CSV;一键检查代币授权(revoke.cash)
- 12 种货币、19 种界面语言;Windows 版本自动更新,且只安装作者签名的更新

## 下载

前往 [最新版本](../../../../releases/latest) 页面,按系统下载安装包:Windows 选 `Holdsight-Setup-…-x64.exe`,macOS 选 `.dmg`,Linux 选 `.AppImage` 或 `.deb`。安装包没有代码签名证书(免费项目),首次运行系统会提示警告;请对照发布页的 SHA-256 校验值确认文件真实。

## 安全吗?

只读,不处理私钥;数据只在本地;界面运行在沙箱中,所有网络请求只允许 https 访问固定的公共数据服务;发布版不含运行时第三方依赖;自动更新必须通过作者的 Ed25519 签名验证。详见 [SECURITY.md](../../SECURITY.md)。

---

完整说明(英文):[README](../../README.md)。本应用仅展示公开信息,不构成投资、税务或法律建议。
