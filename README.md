# XVM Shian

既存XVMの味方・敵テーブル、勝率色分け、表示項目設定を参考にした別アプリです。

## 起動

1. Node.jsをインストールします。
2. `run-xvm.bat`を実行し、生成された`.env`にWGの`APIKEY`とWoWSの`WOWSPATH`を設定します。
3. もう一度`run-xvm.bat`を実行します。
4. サーバー起動後、設定されたポートでブラウザが自動的に開きます。

`WOWSPATH`は`replays`フォルダを含むWoWSのインストール先を指定してください。試合中に`replays/tempArenaInfo.json`が利用可能になると、味方・敵の情報を読み込みます。

画面レイアウトだけを確認する場合は、自動で開いたURLの末尾に`/?demo=1`を付けます。
