# Workspace Explorer

## 0.5.17 · 2026-12-29

- Fix Windows folder grouping and main checkout selection when paths use different separators. Use Orca’s configured launcher and look for `orca.exe` on Windows or `orca-ide` on Linux. Desktop testing on these systems is pending.
- Use only public Host APIs and official CLI commands for session inventory and navigation. Remove direct runtime credentials, private IPC, profile database reads and live audit scripts.
- Group paired Bots by server, use initials and keep terminal splits. Preserve favorite keys when rooms, topics or tabs are unavailable.
- Report Bot chat requests separately from verified workspace switches. Choose the original project chat or Floating thread in Orca.
- Ask before each macOS workspace shortcut. A receipt confirms only the request. Other systems hide this action. See [Security](SECURITY.md).
- Keep the latest workspace highlight, preserve cleared favorites during recovery, and update chat counts after a slow refresh. A conversation across split panes retains its unread mark.

### 简体中文

- 修复 Windows 路径分隔符不一致时的文件夹分组和主工作树识别。优先使用 Orca 指定的命令，未指定时在 Windows 查找 `orca.exe`，在 Linux 查找 `orca-ide`。两种系统均待实机验证。
- 清单和导航只用公开宿主接口及官方 CLI。移除内部运行时凭据读取、私有 IPC、主题数据库查询和真实会话审计脚本。
- 配对机器人按主机分组，头像改为首字。保留终端分屏，缺少群聊、话题或标签时保留收藏标识。
- 区分机器人私聊请求和已核对的工作区切换。项目内的原对话与浮动对话请在 Orca 中选择。
- 新建工作区快捷键仅在 macOS 提供，按次确认。回执只表示已请求。详见[安全说明](SECURITY.md)。
- 快速点击时保留最新的工作区高亮。配置恢复期间清空的收藏不会被旧数据覆盖。慢加载结束后补读清单，同一会话跨窗格保留未读标记。

## 0.5.16 · 2026-12-29

### First public release

- Search the lower pane independently. Save tabs by source and status, drag them across rows and use each row’s overflow menu on narrow screens. The editor previews matches without the search term and updates when the list changes.
- Keep keyboard focus after editing a tab or moving a row break. Show when the chat list is incomplete instead of reporting zero matches.
- Keep project details when multiple bots claim a chat. Exclude archived and orchestration worktrees from the project feed.
- Back up tabs separately so the original 0.5.15 build can restore shared settings. Before switching versions, [back up the profile and follow the migration steps](README.md#local-preferences).
- Switch between Simplified Chinese and English in Display options. Keep the selected language in local preferences and backups.
- Show per-conversation unread dots and running indicators beside timestamps. Keep the status and favorite columns aligned.
- Use native sidebar and Agents list status, names and titles. Skip duplicate agent queries when the worktree inventory is complete.
- Star one conversation from its workspace. Keep navigation controls still on hover. Configure inline expansion by type, and restore previously expanded branches in one click.
- Align icons and titles across favorite projects, bots, groups and conversations at every folder depth.
- Show Bot portraits, member pictures for group chats and project marks in the directory, conversations and favorites. Identify agents by locally drawn initials.
- Save local preference snapshots, recover missing settings on startup and preserve the last populated list when favorites are cleared.
- Show Favorites above Bots or in a separate tab. Hiding the Floating chats tab keeps those chats in All and Favorites.
- Check the selected workspace, original tab and split pane when navigating. Preserve the active project on refusal and ignore late room responses after a newer click.
- Open a bot’s linked workspace before selecting its original chat tab. Check the workspace and selected conversation after navigation.
- Optionally activate Floating chats through native Threads on macOS. The plugin asks before using accessibility controls and never sends a window command.

- Browse projects, worktrees, bots and group chats in a resizable sidebar. Collapse the main sections without changing the folders inside them.
- Organize favorites in nested folders. Drag shortcuts between folders or add a conversation directly from the lower pane.
- Return to recent conversations across workspaces and Floating. Inspect split terminals and child agents without counting the same session twice.
- Keep external project icon requests off by default.

Requires Orca Desktop 1.4.321 or later. Tested on macOS. Read the [security notes](SECURITY.md) and [local preference defaults](README.md#local-preferences) before installing.

### 首次公开发布

- 下栏可以单独搜索对话，按来源和状态保存页签，拖动页签跨行排列。窄栏中每行都有独立的收纳菜单。编辑时的匹配数随列表更新，忽略临时搜索词。
- 编辑页签或移动换行符后保留键盘焦点。列表不完整时显示提示，避免把未知数量误报为零。
- 多个机器人关联同一对话时保留项目详情。项目对话列表排除已归档和用于任务编排的工作树。
- 单独备份页签，让原始 0.5.15 发行包仍能恢复通用设置。切换版本前请[备份配置并查看迁移说明](README.zh-CN.md#本地配置)。
- 在显示设置中即时切换简体中文和英文。语言偏好随本地设置保存和备份。
- 下栏对话时间旁显示运行转圈与未读蓝点。状态图标和收藏按钮分别占用固定位置。
- 优先采用原生侧栏与 Agents 列表的状态、名称和标题。工作树清单完整时跳过重复查询。
- 可从工作树中单独收藏会话，悬停时固定计数和展开按钮。分类型设置展开位置，支持一键收起和恢复。
- 在两种收藏布局中对齐同级项目、机器人、群聊和会话的图标与标题。
- 机器人沿用原头像，群聊显示成员组合头像，项目对话沿用项目图标。收藏和对话列表使用相同标识，旁边显示本地绘制的 Agent 字母标记。
- 在本机保留配置快照，启动时补回缺失的设置。清空收藏前另存上一份带收藏的配置。
- 可在主面板显示收藏，也可使用独立页签。隐藏「浮动对话」页签后，「全部」和收藏仍可查看这些对话。
- 跳转时核对工作区、原标签和分屏。打开请求遭拒时保留原项目高亮，快速切换时忽略先前群聊的迟到响应。
- 从机器人列表或收藏定位关联项目对话时，先切到所属工作区再激活原标签。定位后核对工作区和选中会话。
- 在 macOS 上可选择通过原生 Threads 定位浮动对话。使用辅助功能前先确认，不发送窗口命令。

- 在可调整高度的侧栏中浏览项目、工作树、Bot 和群聊。收起主面板全部分区时保留内部目录状态。
- 在多级收藏目录之间拖动快捷入口，或直接从下方对话面板添加收藏。
- 查找各工作区的最近对话，包括浮动对话。展开查看分屏终端和子 Agent，同一会话只计一次。
- 默认关闭「加载外部项目图标」。

需要 Orca 桌面版 1.4.321 或更新版本，已在 macOS 验证。安装前请阅读[数据和权限](README.zh-CN.md#数据和权限)及[本地配置](README.zh-CN.md#本地配置)。

[Upstream attribution · 上游来源](docs/upstream.md) · [MIT](LICENSE) · [Third-party notices · 第三方声明](THIRD_PARTY_NOTICES.md)
