# 燈譜

聽音樂，自己寫出一份燈光腳本，再用十二盞燈演出來。整個在瀏覽器裡跑，沒有伺服器，也沒有相依套件。聲音不會離開你的裝置。

線上使用：https://z24518261-star.github.io/record-room/light/

## 三種用法

- **聽現場的音樂**：用麥克風聽，任何播放器、音響或電視的聲音都可以。大約八秒跟上拍子。
- **放自己的歌**：先把整首聽完，找出每一拍、每一小節和段落，再寫燈譜。這樣最準。
- **用手打拍子**：麥克風聽不清楚時，按 T 鍵四下以上。

## 燈譜怎麼寫

```
meter 4
scene tube
color #ff5a2c #ff2c8a #8fe8ff

calm:
  1 swell all .5 4
lift:
  1 2 3 4 hit next .9 1
peak:
  1 3 hit even 1 1
  2 4 hit odd 1 1 b
  1 run right .9 2 c %2
```

每一行是：第幾拍、動作、哪些燈、亮度（0–1）、幾拍長，最後可加顏色（a b c）和 `%n`（每 n 小節一次）。

- 動作：`hit` `swell` `run` `hold` `dark`
- 燈：`all` `odd` `even` `left` `right` `inner` `outer` `next` `spark`。`run` 的 `left`、`right` 是方向。
- 段落：`calm` 平靜、`lift` 推進、`peak` 高潮
- 畫面：`wall` `beam` `tube` `ring` `water`

## 檔案

- `dsp.js` 聽：鼓點、拍速、拍點、拍號、段落
- `score.js` 寫譜、讀譜、演出，不碰畫面，可以拿去控制真的燈
- `stage.js` WebGL 畫面
- `main.js` 介面、麥克風、電視視窗
- `demo.js` 用程式合成的示範曲
- `test.mjs` 測試：`node test.mjs`

## 已知限制

- 曲風和情緒是從節奏、音色猜的，不是查來的。
- 沒有鼓或速度一直變的音樂，現場模式會跟得比較鬆。
- 閃爍預設限制在每秒三次內。對光敏感的人請不要關掉。

## 授權

MIT
