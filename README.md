# 云屿乐园 Sky Isle Park

浮空岛游乐园 3D 网页项目（Three.js r160，本地 vendor，无 CDN 依赖）。

## 入口

| 路径 | 说明 |
|------|------|
| `index.html` | 过山车重建版主页 |
| `sky-isle-park-offline.html` | 单文件离线版 |
| `outdoor-scene/index.html` | 户外浮岛场景（蓝调时刻）：`?view=epic\|falls\|deck\|walk` 切换机位 |

## 运行

任意静态服务器即可，例如：

```powershell
python -m http.server 8123 --bind 127.0.0.1
```

然后打开 `http://127.0.0.1:8123/index.html`（户外场景：`/outdoor-scene/index.html`）。

## 目录

- `outdoor-scene/` — 户外浮岛场景（云海 shader、浮岛、瀑布、天空之桥、玻璃观景台）
- `assets-src/` — 贴图与资产源文件
- `qa-reality/`、`outdoor-scene/qa/` — 验收截图
- `build.ps1` / `build-offline.ps1` — 离线单文件打包脚本
