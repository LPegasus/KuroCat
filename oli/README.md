# 奥利 · KuroCat 桌面分支

这个非官方分支以 [KuroCat v5.2.7](https://github.com/qianyiai/KuroCat/releases/tag/v5.2.7) 为基线。公开仓库只包含程序和测试，奥利的两份离线皮肤包由使用者单独保管。普通猫、其他导入角色和原有 Skills 仍使用官方逻辑。

## 为什么在客户端实现

[Skills API v3.1](https://github.com/qianyiai/KuroCat-Skills/blob/main/docs/API-V3.md) 可绘制舞台特效，也可通过 setPose 控制预设的姿态通道。[客户端的 keyPulse](https://github.com/qianyiai/KuroCat/blob/v5.2.7/src/skillStageBridge.ts#L240-L256) 对事件限频，用键码模 4 算出区域，只发手、区域和时间。插件无法据此恢复按下及释放的具体键位，也无法按名称直接调整自定义 GLB 的任意骨骼、眼部材质或接管跨模式交班。这些交互由本分支的渲染器完成，沿用原有衣橱导入方式。

## 使用

1. 完全退出已运行的 KuroCat。定制版和官方版共用默认配置、衣橱和单实例机制。建议先备份下表目录的上一级。独立保存两个程序，避免覆盖官方版。
2. 将 `Oli-2D.kurocat.json` 和 `Oli-3D.kurocat.json` 放进对应的目录。可以只放一份。若目录不存在可创建，若已导入相同的奥利则无需重复导入。
3. 运行定制版。右击桌宠，进入「外观 → 我的领养」选择奥利。开启换班动画后，两版互换或与普通内置猫切换时会发生拌嘴，点击可跳过。
4. macOS 若需要跨应用感应键鼠，请在系统设置的「隐私与安全性」中检查辅助功能和输入监控权限。两版都无需安装 Blender。

| 平台 | 离线导入目录 | 程序 |
| --- | --- | --- |
| Windows x64 | `%APPDATA%\kuro-cat-pet\dropin-packs` | 运行解压后的 `KuroCat.exe`。也可另存两份为 `Oli2D.exe` 和 `Oli3D.exe`，用它们启动和切换同一只桌宠 |
| macOS Apple Silicon / Intel | `~/Library/Application Support/kuro-cat-pet/dropin-packs` | 从 DMG 将 `KuroCat.app` 拖至单独文件夹。构建使用本地临时签名，未经 Apple 公证 |

使用官方更新程序可能将定制程序替换为上游版本。更新定制版请使用本分支的构建。恢复官方版时退出定制版再打开原来的程序，导入的皮肤仍可用，专用动作仅在定制版生效。

## 代码分工

| 目录 | 职责 | 上游接入点 |
| --- | --- | --- |
| [src/oli/identity.ts](../src/oli/identity.ts) | 只识别两份皮肤的固定 ID | 引擎、菜单 |
| [src/oli/2d](../src/oli/2d) | 图层锚点、逐键落爪、摇晃和螺旋眼 | catEngine、plazaSprite2dRenderer |
| [src/oli/3d](../src/oli/3d) | GLB 手臂逆向运动学、连击、视线、耳朵、眼部和舔鼻 | catEngine3d、plazaCharacter3d、glbCharacter3d |
| [src/oli/shift](../src/oli/shift) | 从本地衣橱加载，按需绘制换班，切换或打断时释放临时渲染器 | main、menuMain 和 2D 引擎的离屏绘制入口 |
| [src-tauri/src/oli.rs](../src-tauri/src/oli.rs) | 仅 Windows 下的两个可选启动文件名及切换通知 | lib.rs 的启动与唤醒流程 |

WebView2 的主窗口及菜单必须使用一致的浏览器参数。Windows 的 V8 老生代上限设为 128 MB，build.rs 从 tauri.conf.json 取同一份参数供副窗口使用。这个改动影响整个进程。测试集中在 [oli/tests](tests)，[构建任务](../.github/workflows/oli-build.yml) 单独维护，不更改上游发布流程。

## 同步上游

保留 `main` 跟踪官方代码，在临时分支演练，确认后再决定是否替换发布分支。下面假设 `origin` 指向个人 fork，`upstream` 指向官方仓库。首次从 fork 克隆时可用 `git remote add upstream https://github.com/qianyiai/KuroCat.git`。

```sh
git fetch upstream --tags
git switch -c oli-next oli
git -c core.autocrlf=false rebase -Xignore-space-at-eol upstream/main
git diff --stat upstream/main HEAD
git -c core.whitespace=cr-at-eol diff --check upstream/main HEAD
npm ci
npm run build
node --test oli/tests/2d/rig.test.mjs
node oli/tests/3d/run.mjs "/path/to/Oli-3D.kurocat.json" "/path/to/chromium"
```

上游曾整体调整 Rust 文件的行尾。上面的 rebase 只忽略行尾空白差异，保留逻辑冲突供人工复查。若暂不处理冲突可执行 `git rebase --abort`。每次升级都要检查 ID 判断、键位坐标、拖拽事件、菜单参数和衣橱加载时序。用普通内置猫和其他 GLB 复测隔离。

按上游说明安装 Tauri、Rust 和对应平台的构建依赖。Windows 使用 `npm run tauri -- build --no-bundle`。macOS 先执行 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`，再执行 `npm run tauri -- build --target universal-apple-darwin --bundles app`。推送至 `oli` 分支后，构建任务分别校验 Windows PE 架构和 macOS 双架构签名并保存构建产物。构建不需要私有皮肤包。
