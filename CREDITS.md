# 署名与许可

## 代码

- 本项目代码以 MIT License 发布（见 `LICENSE`），保留原作者版权声明。
- 底座：[wdaaaa/aurora-noel](https://github.com/wdaaaa/aurora-noel)（MIT）。沿用并改造了其中的渲染管线（夜空 + 场景双 Pass、辉光后期）、极光夜空着色器、前景飘雪着色器、星光粒子、金属相框相册、IndexedDB 相册存储、音频与频谱联动、分享链接前后端、MediaPipe 手势识别、开场结构与面板样式。
- [three.js](https://threejs.org/) r181（MIT）、React 19（MIT）、lucide-react（ISC）、MediaPipe Hands（Apache-2.0）。

## 参考

- [xuxufei12/christmas-parlour](https://github.com/xuxufei12/christmas-parlour)「松影平安夜」：参考了它的**方法**——让真实场景物件承载交互（射线拾取物件 → 镜头拉近 → 细节动画 → 发现计数），以及「把小屋连同心意打包成一个 HTML 文件送出」的思路。
- 没有复制它的源码、模型、房间布局、配色、文案或交互组合。本项目的雪夜院子构图、剖面小屋、点灯仪式、铜牌星位、八处秘密、离线礼物文件格式、明信片与录屏运镜均为原创实现。参考项目自身附带的 three.js 许可（MIT）同样适用于本项目使用的 three.js。

## 素材

- 所有 3D 物件与纹理由代码生成，没有使用外部模型或图片。
- 字体：Cormorant Garamond、Noto Serif SC 按 SIL Open Font License 分发，许可文件位于 `public/fonts/`。
- 默认音乐为外链 Ikson《Christmas》；外链不可用时播放原项目内生成的《Silent Night》八音盒编曲（`public/audio/`）。离线礼物文件会内嵌后者，或内嵌送礼人上传的曲子。
