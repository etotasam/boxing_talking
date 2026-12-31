# ボクシングについてトークするアプリです

[Boxing Talking](https://www.boxtalk.xyz/)

## 使用言語 フレームワーク ライブラリ等

### Docker

開発環境は Docker で作成し、開発しています。
本番環境では Docker は使用していません。

### React.js Typescript

vue.js と比べて使い慣れている React を使用しています。
型等でエラーを事前に察知してスムーズに開発できるように TypeScript を使用しています。

### Tailwind CSS

CSS ライブラリは自由度の高い Tailwind を採用しました。

### PHP, Laravel

backend は Laravel を api サーバーとして使用しています。

### AWS (EC2, S3, RDS, CloudFront, ALB)

frontend の静的ファイルは S3

backend は EC2
EC2 から github のコードを clone, pull でデプロイ

### Codex のサブエージェント

[プロジェクト設定](.codex/config.toml) では、親を除く同時起動の上限を3に設定しています。
[役割別の設定](.codex/agents/) で、Worker は Sol（medium）、Explorer と Tester は Luna（high）を指定しています。
Planner と Reviewer は親のモデルと推論強度を引き継ぐため、起動時にどちらも指定しません。
個人設定などの `[agents]` に `default_subagent_model` や `default_subagent_reasoning_effort` がある場合は、親からの継承よりそちらが優先されます。
実行権限は親セッションで管理します。各役割の変更範囲は作業上の指示であり、個別のサンドボックスによる制限はありません。
