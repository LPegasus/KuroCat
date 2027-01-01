# 奥利 Ori · KuroCat 桌面版

这个非官方分支基于 [KuroCat v5.2.7](https://github.com/qianyiai/KuroCat/releases/tag/v5.2.7)，内置奥利 2D、2D 新年红衣和 3D。三份[完整皮肤包](skins)及相关测试都在仓库里。安装时无需额外下载模型、复制 JSON 或安装 Blender。

## 安装与切换

请使用 [LPegasus/KuroCat 的发行版](https://github.com/LPegasus/KuroCat/releases/latest)。官方安装包和之前的旧构建不含这项预装功能。

1. 如果电脑上已有 KuroCat，先从系统托盘或菜单栏完全退出。定制版和原版共用同一份用户配置，建议分开存放程序。
2. Windows x64 解压 ZIP 后运行 `KuroCat.exe`。macOS 打开通用版 DMG，将 `KuroCat.app` 拖到一个单独的文件夹再启动。Windows 便携版未经代码签名，Mac 版使用临时签名，未经 Apple 公证。Mac 跨应用感应键鼠可能需要授予辅助功能与输入监控权限。
3. 全新配置默认选中「奥利 Ori · 3D」。已有配置保留当前猫和配饰。右击桌宠，进入「外观 → 我的领养」选择原版 2D、「奥利 Ori · 新年红衣」或 3D。之前导入的同款可能仍显示为「奥利 · 2D」或「奥利 · 3D」。
4. 三套皮肤都支持逐键落爪、拖拽晃晕和换班拌嘴。3D 额外支持跟随指针抬头、耳朵补偿和舔鼻。Windows 还可以将程序副本命名为 `Ori2D.exe`、`OriNewYear.exe` 和 `Ori3D.exe`，分别启动原版 2D、新年红衣和 3D。

新年红衣是独立的 [2D 皮肤包](skins/Ori-NewYear-2D.kurocat.json)，与原版共用动作。Ori 5.2.7.3 及更早的程序可以单独导入新皮肤，但只有包含新年版支持的构建才会为它启用奥利专属动作。

首次运行会在当前配置的衣橱中补齐缺少的版本。旧皮肤 ID 和旧启动器名称仍然受支持。程序尊重后续的手动删除。如果需要恢复，在退出后将 [skins](skins) 中相应的 JSON 放入下方目录并重新启动。文件直接放在该目录下，成功导入后会带有 `.imported` 后缀。

| 平台 | 手动恢复目录 |
| --- | --- |
| Windows | `%APPDATA%\kuro-cat-pet\dropin-packs` |
| macOS | `~/Library/Application Support/kuro-cat-pet/dropin-packs` |

从 **Ori 5.2.7.2** 起，Windows 和 Mac 的后台检测与手动检查只读取 [LPegasus/KuroCat 的最新正式版](https://github.com/LPegasus/KuroCat/releases/latest)。点击更新后会在浏览器下载对应的 ZIP 或 DMG，退出后再替换程序。连接失败时不会切换到官方渠道。5.2.7.1 及更早版本需从上方链接手动升级一次。

发布新版时，调整 [ori_updates.rs](../src-tauri/src/ori_updates.rs) 的 VERSION 末位，按 `ori-主版本.次版本.补丁.修订号` 打标签。保留工作流的 Windows 和 macOS 文件名。macOS 可运行 `cargo test --manifest-path src-tauri/Cargo.toml --lib updater::ori_updates`。Windows 测试程序需要与桌面端一致的 Common Controls v6 清单。前面三段跟随 KuroCat 的 Cargo 版本。

## 代码隔离

[Skills API v3.1](https://github.com/qianyiai/KuroCat-Skills/blob/main/docs/API-V3.md) 可控制预设姿态和舞台特效。[客户端的 keyPulse](https://github.com/qianyiai/KuroCat/blob/v5.2.7/src/skillStageBridge.ts#L240-L256) 只发送限频后的分区、左右手和时间，无法由此还原每个键的按下和松开。自定义 GLB 骨骼、眼部材质和跨模式换班也需要渲染器支持。

| 目录 | 职责 |
| --- | --- |
| [src/ori](../src/ori) | 皮肤识别、2D 落点、3D 反向运动学和表情、换班舞台 |
| [src-tauri/src/ori.rs](../src-tauri/src/ori.rs) | 在编译时嵌入三份皮肤，调用原有导入逻辑，每个配置单独记录安装状态 |
| [src-tauri/src/ori_windows.rs](../src-tauri/src/ori_windows.rs) | Windows 选用的启动别名和进程间切换 |
| [ori/tests](tests) | 资源、落键及动作回归测试 |
| [ori-build.yml](../.github/workflows/ori-build.yml) | Windows 便携版和 Mac 通用版的构建、架构和签名校验 |

WebView2 的主窗口及菜单必须使用一致的浏览器参数。Windows 的 V8 老生代上限设为 128 MB，build.rs 从 tauri.conf.json 取同一份参数供副窗口使用。这个改动影响整个进程。

## 同步上游

在临时分支演练。下面假设 `origin` 指向个人 Fork，`upstream` 指向官方仓库。首次克隆时可用 `git remote add upstream https://github.com/qianyiai/KuroCat.git`。

```sh
git fetch upstream --tags
git switch -c ori-next ori
git -c core.autocrlf=false rebase -Xignore-space-at-eol upstream/main
git diff --stat upstream/main HEAD
git -c core.whitespace=cr-at-eol diff --check upstream/main HEAD
npm ci
npm run build
node --test ori/tests/2d/rig.test.mjs ori/tests/packs.test.mjs
node ori/tests/3d/run.mjs ori/skins/Ori-3D.kurocat.json "/path/to/chromium"
```

上游曾整体调整 Rust 文件的行尾。上面的 rebase 只忽略行尾空白差异，保留逻辑冲突供人工复查。若暂不处理冲突可执行 `git rebase --abort`。升级后需分别检查全新配置、带有旧版奥利的衣橱及已手动删除皮肤的配置。

按上游说明安装 Tauri、Rust 和对应平台构建依赖。Windows 使用 `npm run tauri -- build --no-bundle`。macOS 先执行 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`，再执行 `npm run tauri -- build --target universal-apple-darwin --bundles app`。
