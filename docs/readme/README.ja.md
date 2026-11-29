<div align="center">

<img src="../../src/renderer/static/assets/logo.svg" width="72" alt="Holdsight" />

# Holdsight

**Windows・macOS・Linux 対応の無料オープンソース暗号資産ポートフォリオ管理アプリ。プライベート、閲覧専用、アカウント不要、トラッキングなし。**

[English](../../README.md) · [中文](README.zh-CN.md) · [हिन्दी](README.hi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Türkçe](README.tr.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [Українська](README.uk.md) · [فارسی](README.fa.md)

</div>

<img src="../img/portfolio.png" alt="Holdsight" width="900" />

## Holdsight

Holdsight は**閲覧専用の暗号資産ポートフォリオ管理デスクトップアプリ**です。**公開ウォレットアドレス**または **ENS 名**を貼り付けると、公開ブロックチェーンを読み取り、残高、ステーキング資産、損益、資産価値の推移、最近の取引をひとつの画面に、選んだ通貨で表示します。秘密鍵やシードフレーズは一切求めず、**資産を動かすことはできません**。アカウント、クラウド、解析はなく、データはすべて暗号化されてお使いのパソコンにだけ保存されます。

## 主な機能

- 16 ネットワーク対応:Bitcoin、Ethereum、Solana、TRON、BNB Chain・Base・Arbitrum・Optimism・Polygon などの EVM
- 取引所・手入力の保有分:数量を入力するだけでリアルタイム価格を自動反映(77 銘柄)、API キー不要
- 平均取得単価による損益:銘柄ごと・ポートフォリオ全体
- ステーキング資産の自動検出(stETH、rETH、JitoSOL など)
- 価格アラートとウォレットの入出金通知(トレイに常駐)
- 7 日・30 日・90 日・全期間の資産推移
- 残高の非表示、PIN ロック、ダーク/ライトテーマ。スパム エアドロップやゼロ額の「アドレスポイズニング」送金は初期設定で非表示
- パスワード保護の暗号化バックアップ(AES-256)、CSV 出力、トークン承認の確認(revoke.cash)
- 12 通貨・19 言語。Windows では作者の署名付きアップデートのみを自動インストール

## ダウンロード

[最新リリース](../../../../releases/latest)を開き、お使いの環境のファイルをダウンロードしてください。Windows は `Holdsight-Setup-…-x64.exe`、macOS は `.dmg`、Linux は `.AppImage` または `.deb`。インストーラーはコード署名されていない(無料プロジェクトのため)ので、初回起動時に警告が表示されます。リリースに記載の SHA-256 で確認してください。

## 安全ですか?

閲覧専用で秘密鍵には触れません。データはパソコン内のみ。ウィンドウはサンドボックスで動作し、通信は固定された公開サーバーへの https のみ。実行時のサードパーティ依存なし。アップデートは作者の Ed25519 署名が正しい場合のみインストールされます。詳細は [SECURITY.md](../../SECURITY.md)。

---

詳しい説明(英語):[README](../../README.md)。公開情報を表示するものであり、金融・税務・法律上の助言ではありません。
