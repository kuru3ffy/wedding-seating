# wedding-seating

結婚式の席次表を自動作成・シミュレーションする Web アプリ。

ゲストのタグや人間関係ルール（近づけたい／離したい／親族は後方）をもとに座席を自動配置し、ドラッグ＆ドロップで手動調整できる。新郎新婦での共同編集に対応予定。

## ドキュメント

- 要件定義（正本）: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)

## 技術スタック

- React + TypeScript + Vite
- Radix Themes（UI）
- @dnd-kit（ドラッグ＆ドロップ）
- Phase 1 は localStorage でローカル完結。Phase 2 で Google ログイン＋Cloud Run を予定

## 開発

```bash
npm install
npm run dev
```

## 状態

- 提出期限（想定）：2027年2月1日
- 現在：Phase 1（ローカル完結 MVP）を実装中
