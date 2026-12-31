# 計画文書一覧

## 現在の計画・保留事項

- [採点結果の提出・DB保存](2026-12-29-scorecard-submission.md)
  - Phase 1-6 まで完了。本人限定の採点取得・提出APIを検証済み。次は Phase 1-7 の受付開始後の出場選手・予定数の変更制限と整合性確認。

- [試合の採点ページ](2026-12-01-match-scorecard.md)
  - 単一試合API、採点画面への導線、ラウンド採点（基本点の手動変更・勝者制限・ダウンと減点の表示を含む）、途中決着、ブラウザ下書きの保存・復元を実装済み。次はログインユーザーが完了した採点を提出できるようにし、提出版をDBに保存する。

- [依存・実行環境更新](2026-10-22-dependency-runtime-update.md)
  - 進捗：P0〜P5完了。P4の開発依存の監査指摘2件は未対応。P6は承認範囲の検証・レビュー・後片付け完了。
  - Composer再監査：残り4件に対応し、両監査で指摘0件。隔離回帰確認・最終レビュー完了。PR #230（`d933ebcc`）で `develop` に統合済み。
  - 残課題：Composer更新の本番反映と反映時の確認、定期DBバックアップ。Node暫定版は24.22.2への更新・検証・通常環境への反映まで完了。

## 履歴一覧

- [Laravel / PHP](archive/laravel-php/)：段階的アップグレード・検証・統合の記録。
- [依存・実行環境更新](archive/dependency-runtime/)：依存パッケージ・Node・MySQL更新と統合の記録。
- [画面改善・Query移行](archive/frontend-features/)：採点方法の変更・予想受付バッジ・ユーザーメニュー・TanStack Query移行の記録。
- [文書整理](archive/documentation/)：Plan Documentの配置・参照整理の記録。
