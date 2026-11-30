# Symfony Mailer のセキュリティ更新

## Goal

現行の Symfony Mailer 7.4.19 に対する CVE-2026-133751 と CVE-2026-133755 を解消し、登録メールが引き続き組み立てられることを確認する。[Symfony Mailer 7.4.24 リリース](https://github.com/symfony/mailer/releases/tag/v7.4.24)

## Tasks

- [x] Docker の Composer で `symfony/mailer` を 7.4.24 に `--no-install --no-scripts --no-plugins` を付けて部分更新し、ロック差分が Mailer に限られ、Mime が 7.4.22 であることを確認する。
- [x] 開発依存込みと `--no-dev` のロック監査を再実行し、Mailer の2件が消え、その他の指摘に変化がないか確認する。
- [x] ロックから依存をインストールした隔離テスト環境で `MailSendJobTest` と `PreUserCreateTest`、続けてバックエンド全体を実行する。外部送信を行わない `array` トランスポートで登録メールの宛先・日本語件名・本文リンクを確認する。
- [x] Reviewer subagent による最終レビュー。

## Scope and Impact

- 変更対象は `backend/composer.lock` の Mailer。登録メールの組み立てと送信に関わる依存を更新する。実 SMTP への接続・送信と TLS の確認は別途の本番確認で扱う。
- Laravel・HttpKernel・Routing の4件は[依存・実行環境更新計画の残課題](../../2026-10-22-dependency-runtime-update.md#composer再監査2026-11-30)で追跡する。

## Approach and Rationale

- Symfony全体の更新も候補だが、Mailer 7.4.24 で対象の2件を解消できるため、影響範囲を絞れる単体更新を提案する。
- Composer 2.9.4 の一時 Docker コンテナで `composer update symfony/mailer:7.4.24 --dry-run --no-install --no-scripts --no-plugins --no-interaction` を実行済み。解決結果は Mailer 1件の更新のみで、更新後の監査見込みは3パッケージ・4件だった。実際の更新と再監査は承認後に行う。

## Outcome

2026-11-30 JST、`codex/symfony-mime-audit` で、Docker の Composer 2.9.4 を使い Mailer のみ 7.4.19 から 7.4.24 に更新した。ロックファイル全体の比較で、Mime 7.4.22 を含めて他のパッケージに差分がないことを確認した。

- 開発依存込み・`--no-dev` の両ロック監査で Mailer の2件は解消。Laravel・HttpKernel・Routing の同じ4件が残った（両方とも終了コード1、保守終了パッケージ0件）。Mime の指摘は両方とも0件。
- PHP 8.5.13、SQLite インメモリ DB、ネットワークを遮断した隔離 Docker Compose で実行。対象テストは5件成功（27 assertions）、バックエンド全体は172件成功、既存スキップ1件（`BoxerTitleSnapshotUpdateTest::testSetUp`、446 assertions）。`array` トランスポートで登録メールの宛先、日本語件名、HTML本文の確認リンクが一致した。
- Reviewer subagent の最終レビューで必須指摘なし。隔離 PHP コンテナは削除済み。通常環境へのインストールと実 SMTP/TLS の検証は別途扱う。
