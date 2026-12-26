# Safari 版(macOS)のビルドと導入

配布用の ZIP はありません。使う Mac でソースからビルドします。
拡張機能のコードは Chrome 版と共用で、このフォルダには Safari 用の Xcode プロジェクトがあります。

## 必要なもの

- macOS 27.3 以降
- Xcode 27.3 以降(一度起動して、追加コンポーネントの導入を済ませる)
- Xcode の設定で追加した Apple Account

## 初回の手順

1. 取得する(非公開リポジトリは、先に `gh auth login` などでログインする)

   ```bash
   git clone https://github.com/remylog/x-list-badge.git ~/Developer/x-list-badge
   ```

2. プロジェクトを開く

   ```bash
   open ~/Developer/x-list-badge/"safari/X List Badge/X List Badge.xcodeproj"
   ```

3. 「Signing & Capabilities」で、アプリと Extension の**両方**の Team を選ぶ
4. ビルドして `~/Applications` に入れる

   ```bash
   cd ~/Developer/x-list-badge && xcodebuild -project "safari/X List Badge/X List Badge.xcodeproj" -scheme "X List Badge" -configuration Release -derivedDataPath /tmp/safari-build-x-list-badge build && mkdir -p ~/Applications && ditto "/tmp/safari-build-x-list-badge/Build/Products/Release/X List Badge.app" ~/Applications/"X List Badge.app" && open ~/Applications/"X List Badge.app"
   ```

   `BUILD SUCCEEDED` のあと、アプリのウィンドウが開けば成功です。
5. Safari の「設定」→「機能拡張」でオンにする
6. x.com へのアクセスを許可してページを再読み込みし、リストのメンバー画面を開くとバッジが出ます。

一覧に出ないときは Safari を開き直します。それでも出ないときは、開発者向け設定の「未署名の機能拡張を許可」をオンにします(Safari を終了すると戻ります)。

収集データは Chrome 版と別で、引き継がれません。

`~/Applications` のアプリを削除すると、拡張機能も使えなくなります。

## 更新

```bash
cd ~/Developer/x-list-badge && git pull --autostash
```

そのあと手順 4 をもう一度実行し、ページを再読み込みします。

## 開発時の注意

- Team を選ぶとプロジェクトファイルに Team ID が書き込まれます。この変更はコミットしないでください
- 拡張機能にファイルやフォルダを追加したときは、Xcode の Extension ターゲットにも追加してください
