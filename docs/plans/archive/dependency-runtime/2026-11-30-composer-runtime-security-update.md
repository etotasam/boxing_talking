# Composer 実行時依存のセキュリティ更新

## Goal

当時の `develop`（`9f3a1675`）の Composer ロックで検出された4件に対応する。開発依存込み・`--no-dev` の両監査で対象の4件が解消し、バックエンドの主要な振る舞いを維持できることを確認する。[前回の監査記録](../../2026-10-22-dependency-runtime-update.md#composer再監査2026-11-30)

## Tasks

- [x] Docker の Composer で下記4パッケージを指定して部分更新し、追加・削除がなく、ロック差分の対象が4パッケージに限られることを確認する。
- [x] 更新後ロックで開発依存込み・`--no-dev` の監査を再実行し、対象4件の解消と新規指摘の有無を確認する。
- [x] 現行 Dockerfile の PHP 8.5.13 を使う隔離環境に更新後ロックから依存を入れ、認証・CSRF、試合一覧、コメントのカーソルページング、登録メールを回帰確認する。関連テストの後にバックエンド全体を実行する。
- [x] 隔離した Nginx/PHP でヘルスチェック、Web の設定済みリダイレクト先、登録メールの宛先・日本語件名・本人確認リンクを確認する。メール送信には `array` トランスポートを使う。
- [x] Reviewer subagent による最終レビュー。

## Scope and Impact

- 変更対象は `backend/composer.lock`。Laravel Framework を 13.38.0 → 13.40.0、Symfony HttpKernel・HttpFoundation・Routing を各 7.4.23 → 7.4.24 に更新する。既存の宣言制約で解決でき、Mime 7.4.22 と Mailer 7.4.24 を維持する。アプリのコード・設定変更と実 SMTP/TLS・本番プロキシの確認は対象外。
- Laravel と HTTP 処理の依存更新のため、認証・ミドルウェア、ルーティング、URL 生成、一覧とページングを重点確認する。対象テストの候補は `UserLoginTest`、`UserAuthCheckTest`、`RequestForgeryProtectionTest`、`ApiRequestMiddlewareTest`、`IndexMatchTest`、`IndexCommentTest`、`PreUserCreateTest`、`MailSendJobTest`。全体テストで既存スキップと新規の失敗・警告を区別する。

## Approach and Rationale

### 監査指摘の原因

Docker の Composer 2.9.4 で `composer audit --locked --format=json` と `--no-dev` 付きの同コマンドを再実行した。両方で同じ3パッケージ・4件を検出し、保守終了パッケージ0件、終了コード1。現行ロックのバージョンが公開アドバイザリーの影響範囲に入るためで、アプリの実行エラーを観測した結果ではない。重大度の配信値は Laravel が `low`、Symfony の3件は未設定。

| 指摘 | 原因・影響条件 |
| --- | --- |
| Laravel CVE-2026-128083 | Concurrency のプロセス実行で、タスクの標準出力に出た利用者由来のデータを内部結果として解釈し得る。対象機能を呼ぶ経路があり、タスクが信頼できない入力を標準出力に書く場合に影響する。13.40.0 で修正。[Laravel 公式](https://github.com/laravel/framework/security/advisories/GHSA-63hm-g96r-2m2q) |
| HttpKernel CVE-2026-133743 | インラインフラグメント処理で、サブリクエスト用の信頼済みプロキシ設定がメインリクエストにも及ぶ。ループバック経由のメインリクエストで、信頼されるべきでない転送ヘッダーがアセットや絶対 URL の生成に影響し得る。7.4.24 で修正。[Symfony 公式](https://symfony.com/cve-2026-133743) |
| Routing CVE-2026-133746 | URL 生成時、先頭のパスパラメーターの扱いが不十分で、信頼できない値が渡ると生成先が別ホストとして解釈され得る。7.4.24 で修正。[Symfony 公式](https://symfony.com/cve-2026-133746) |
| Routing CVE-2026-133754 | URL 生成時、ホストの可変部分に使う値の検証が不足し、信頼できない値が渡ると意図したホストと生成先が変わり得る。7.4.24 で修正。[Symfony 公式](https://symfony.com/cve-2026-133754) |

アプリのコードを検索した範囲では、該当する Concurrency 呼び出し、Symfony のインラインフラグメント、可変ホストを使うルートや信頼できないパス値を Symfony の URL 生成器に渡す経路は確認できなかった。開発用 Nginx は FastCGI で PHP に接続する。本番の到達条件は未検証。

### 更新方法の比較

`composer.json` と `composer.lock` のコピーだけを読み取り専用でマウントし、以下を元の同じロックから個別に試行した。全ケースで `--dry-run --no-install --no-scripts --no-plugins --no-interaction` を使用した。

| 指定対象 | 解決結果 | dry-run 時の指摘見込み |
| --- | --- | --- |
| Laravel 13.40.0 | Laravel のみ更新 | 3件 |
| HttpKernel 7.4.24 | 依存解決エラー（終了コード2） | 更新候補なし |
| Routing 7.4.24 | Routing のみ更新 | 2件 |
| HttpKernel と HttpFoundation 各 7.4.24 | 2パッケージ更新 | 3件 |
| 指摘対象の3パッケージ | 同じ依存解決エラー（終了コード2） | 更新候補なし |
| Laravel 13.40.0 と Symfony 3パッケージ各 7.4.24 | 4パッケージ更新、追加・削除0件 | 0件 |

解決エラーの原因は、HttpKernel 7.4.24 が HttpFoundation `^7.4.24|^8.1.12` を要求する一方、部分更新の指定外にある HttpFoundation が現行ロックの 7.4.23 に固定されること。Symfony 公式もこの同時更新を修正の一部として説明している。

4パッケージを明示した一括部分更新を採用する。個別に分けても HttpKernel と HttpFoundation の同時更新が必要で、4件を解消する最終的な変更範囲は同じ。一括で更新後の組み合わせを検証でき、`-W` による依存範囲の拡大も不要。承認後は同じ指定で `--dry-run` を外してロックを生成し、隔離インストールと再監査を別工程で行う。ロック生成前に監査や依存解決の前提が変わった場合は、差分を再提示する。

## Outcome

- **実施内容**: `codex/composer-runtime-security-update` の作業ツリーで `backend/composer.lock` のみを部分更新した。Laravel Framework は 13.40.0、Symfony HttpKernel・HttpFoundation・Routing は各 7.4.24。`9f3a1675` と構造比較し、パッケージの追加・削除、対象外パッケージ、ロックのトップレベル項目、`composer.json` に変更がないことを確認した。Mime 7.4.22 と Mailer 7.4.24 は維持した。
- **監査**: Docker の PHP 8.5.13 / Composer 2.9.4 で Reviewer が `composer validate --no-check-publish` と両ロックの監査を再実行した。更新前は開発依存込み・`--no-dev` の両方で同じ4件（終了コード1）、更新後は両方で `advisories=[]`、`abandoned=[]`（終了コード0）。
- **回帰テスト**: 隔離環境のロックがベース・作業ツリーとそれぞれ一致し、対象4パッケージの導入版も一致することを確認した。実行ログでは、認証・CSRF、試合一覧、コメントのカーソルページング、登録メールを含む関連テストが84件成功（139 assertions）。全体は更新前後とも171件成功・2件スキップ（445 assertions）で、失敗・新規警告はなかった。スキップは `BoxerTitleSnapshotUpdateTest` と、フロントエンド未マウントによる `CustomErrorCodesTest` の同期確認。Composer インストールでは前後とも既存の PSR-4 警告2件が報告された。
- **スモーク確認**: 実施報告とハーネスを確認した。ホストポートを公開しない隔離 Compose で、リポジトリの Nginx 設定と Nginx 1.31.9 を使用。`GET /api/health` は成功し、応答は `{"health-check":"ok"}` と一致した。`/` と `/isolated-smoke` は合成の `APP_URL` に HTTP 302。同じ PHP コンテナの登録メールジョブを実際の `array` トランスポートで動かし、宛先・日本語件名・本人確認リンクの署名とペイロードのユーザー ID を確認した。隔離 Compose は終了済み。
- **最終レビュー**: 全タスク完了、修正必須の指摘なし。結果は作業ブランチの未コミット差分と隔離環境に限る。本番反映・本番プロキシ経由の挙動、実 SMTP/TLS は対象外で未確認。脆弱性の再現は行っていない。
