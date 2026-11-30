# 計画文書一覧

## 現在の計画・保留事項

- [依存・実行環境更新](2026-10-22-dependency-runtime-update.md)
  - 進捗：P0〜P5完了。P4の開発依存の監査指摘2件は未対応。P6は承認範囲の検証・レビュー・後片付け完了。
  - Composer再監査：Mime 7.4.22 と Mailer 7.4.24 の対象の指摘は解消。両監査で同じ4件が残る。Mailer 更新後のバックエンド回帰確認とレビューは完了。
  - 残課題：Composerの残件、本番環境の確認、定期DBバックアップ。Node暫定版は24.22.2への更新・検証・通常環境への反映まで完了。

- [試合情報を Google カレンダーに追加](2026-11-27-add-match-to-google-calendar.md)
  - 状態：提案中・実装未承認。

## 履歴一覧

- [Laravel / PHP](archive/laravel-php/)：段階的アップグレード・検証・統合の記録。
- [依存・実行環境更新](archive/dependency-runtime/)：依存パッケージ・Node・MySQL更新と統合の記録。
- [画面改善・Query移行](archive/frontend-features/)：予想受付バッジ・ユーザーメニュー・TanStack Query移行の記録。
- [文書整理](archive/documentation/)：Plan Documentの配置・参照整理の記録。
