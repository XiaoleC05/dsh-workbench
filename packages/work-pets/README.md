# dsh-work-pets

DSH 右侧栏像素动物办公室，按真实会话活动显示角色，并提供项目内的新建与恢复入口。

## 功能

- 六个固定工位，主工位和五个子智能体工位。
- 角色从门口入座，动作对应思考、读取、写入、终端、联网和等待状态。
- 需要用户处理时显示醒目提醒，可直接进入对应会话。
- 会话完成、失败、取消或阻止时播放离场表现，并显示可关闭的结果提醒。
- 选择 DSH 已登记的工作区，在该项目中打开空白新会话。
- 查看当前项目的最近会话，点击后由 DSH 打开并继续原会话。
- 新会话打开 DSH 原生对话区。输入并发送任务后，智能体开始运行。
- 保留原生右侧栏、键盘操作、减少动态效果和中英文界面。

## 安装

在 DSH 的 Plugins 页面选择 Add plugin，然后选择本目录。

或调用 `plugin_manager` 的 `install_bundle` 操作并指定本目录绝对路径。

## 开发

```powershell
npm.cmd test
npm.cmd run check
npm.cmd run build
```

`build` 会生成原创像素素材并构建客户端模块。

## 隐私

办公室读取当前会话的活动状态、DSH 工作区名称、会话标题和会话状态。界面不显示项目路径，也不读取提示词、工具参数或结果正文。新建与恢复操作通过 DSH 的工作区和会话导航接口完成，继续遵循 DSH 的权限检查。

插件只在本机 `localStorage` 保存办公室开关偏好 `dsh.work-pets.open`。

## 卸载

在 DSH 插件管理器中移除 `dsh-work-pets`，或调用 `plugin_manager` 的 `remove_bundle` 操作并指定该包名。

移除插件后如需清除办公室偏好，可在 DSH 开发者工具控制台运行 `localStorage.removeItem('dsh.work-pets.open')`。

## 许可

代码与原创像素素材均采用 MIT 许可。
