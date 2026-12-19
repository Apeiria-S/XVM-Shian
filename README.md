# XVM Shian

戦闘開始時、戦闘数、勝率、K/Dなどのデータを表示するアプリです。  
ベースにしたXVM  
https://github.com/l-nq-9/wows-XVM

## 起動

1. Node.jsをインストールします。
2. `run-xvm.bat`を実行し、生成された`.env`にWGの`APIKEY`とWoWSの`WOWSPATH`を設定します。
3. もう一度`run-xvm.bat`を実行します。
4. サーバー起動後、設定されたポートでブラウザが自動的に開きます。

試合中に`tempArenaInfo.json`が利用可能になると、味方・敵の情報を読み込みます。`REPLAYSPATH`にはこのファイルが保存される`replays`フォルダのパスを指定できます。空欄の場合は、従来どおり`WOWSPATH\replays`を使用します。

表示設定の「前回の戦闘情報を保持」を有効にすると、戦闘終了後も次の戦闘が始まるまで直前の結果を表示します。戦闘情報はアプリ終了時に破棄されます。

## WG API KEYの取得方法
1. [My Applications | Developer Room](https://developers.wargaming.net/applications/)にアクセスし、対象リージョン（サーバー）のWargaming.netアカウントでログインする。
2. 初回は利用規約の案内が出たら内容を確認して同意する。
3. アプリ追加画面で名前を入力し、Mobileを選ぶ。
4. 作成されたカードに表示される ID: の後ろの文字列をコピーして使う。


## 以下原文
## 必要なもの
- リプレイを残すようにする設定
- Nodejs
- JavaScript有効のWebブラウザ

## 動作環境
node jsのバージョン13で作ったので, 13以上だと動きそうです.

## はじめに
.envファイルに必要情報を書いておいてください.
- APIKEY：WGのアプリケーションなんちゃらから取得するやつ
- APIURL：ASIAサーバなら変えなくてヨシ
- WOWSPATH：ゲームがあるPC上のディレクトリのパス