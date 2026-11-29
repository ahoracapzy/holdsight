<div align="center">

<img src="../../src/renderer/static/assets/logo.svg" width="72" alt="Holdsight" />

# Holdsight

**Windows, macOS, Linux용 무료 오픈소스 암호화폐 포트폴리오 트래커. 개인정보 보호, 읽기 전용, 계정 불필요, 추적 없음.**

[English](../../README.md) · [中文](README.zh-CN.md) · [हिन्दी](README.hi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Türkçe](README.tr.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [Українська](README.uk.md) · [فارسی](README.fa.md)

</div>

<img src="../img/portfolio.png" alt="Holdsight" width="900" />

## Holdsight

Holdsight는 **읽기 전용 암호화폐 포트폴리오 트래커** 데스크톱 앱입니다. **공개 지갑 주소** 또는 **ENS 이름**을 붙여넣으면 공개 블록체인을 읽어 잔액, 스테이킹 자산, 손익, 자산 가치 추이, 최근 활동을 한곳에서 원하는 통화로 보여 줍니다. 개인키나 시드 구문을 절대 요구하지 않으며 **자금을 이동할 수 없습니다**. 계정, 클라우드, 분석 도구가 없고 모든 데이터는 암호화되어 내 컴퓨터에만 저장됩니다.

## 주요 기능

- 16개 네트워크: Bitcoin, Ethereum, Solana, TRON, BNB Chain·Base·Arbitrum·Optimism·Polygon 등 EVM 네트워크
- 거래소·수동 보유 자산: 수량만 입력하면 실시간 가격이 자동 반영(77개 코인), API 키 불필요
- 평균 매수가 기준 손익: 코인별, 전체 포트폴리오별
- 스테이킹 자산 자동 인식(stETH, rETH, JitoSOL 등)
- 가격 알림 및 지갑 입출금 알림, 트레이에서 조용히 실행
- 7일 / 30일 / 90일 / 전체 자산 가치 기록
- 잔액 숨기기, PIN 잠금, 다크·라이트 테마. 스팸 에어드롭과 0 금액 "주소 중독" 전송은 기본적으로 숨김
- 비밀번호로 보호되는 암호화 백업(AES-256), CSV 내보내기, 토큰 승인 확인(revoke.cash)
- 12개 통화, 19개 언어. Windows에서는 제작자가 서명한 업데이트만 자동 설치

## 다운로드

[최신 릴리스](../../../../releases/latest)를 열고 시스템에 맞는 파일을 받으세요. Windows는 `Holdsight-Setup-…-x64.exe`, macOS는 `.dmg`, Linux는 `.AppImage` 또는 `.deb`. 설치 파일은 코드 서명이 되어 있지 않아(무료 프로젝트) 처음 실행할 때 경고가 표시됩니다. 릴리스에 게시된 SHA-256으로 확인하세요.

## 안전한가요?

읽기 전용이며 개인키를 다루지 않습니다. 데이터는 내 컴퓨터에만 저장됩니다. 창은 샌드박스에서 실행되고 인터넷은 고정된 공개 서버 목록에 https로만 접근합니다. 실행 시 서드파티 의존성이 없습니다. 업데이트는 제작자의 Ed25519 서명이 유효할 때만 설치됩니다. 자세한 내용은 [SECURITY.md](../../SECURITY.md).

---

전체 설명(영어): [README](../../README.md). 공개 정보를 보여 주는 앱이며 금융·세무·법률 자문이 아닙니다.
