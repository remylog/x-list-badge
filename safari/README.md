# Safari 版（macOS）

拡張機能のコードは Chrome 版と共用です（リポジトリ直下）。このフォルダには Safari 用の Xcode プロジェクトだけがあります。

## 入れ方

1. `X List Badge/X List Badge.xcodeproj` を Xcode で開く
2. 「Signing & Capabilities」で、アプリと Extension の両方の Team を選ぶ
3. ⌘R で実行する
4. Safari の「設定」→「機能拡張」でオンにし、対象サイトを許可する

一覧に出ないときは、Safari の開発者向け設定で「未署名の機能拡張を許可」をオンにします（Safari を終了すると戻ります）。

ツールバーの X List Badge から確認できます。収集データは Chrome 版と別で、X のリストを開くと蓄積されます。

## 更新のしかた

- コードを直したら Xcode で ⌘R を押し、ページを再読み込みする
- 拡張機能にファイルやフォルダを**追加**したときは、Xcode の Extension ターゲットにも追加する
- Team を選ぶとプロジェクトファイルに Team ID が書き込まれます。公開リポジトリではコミットしないでください
