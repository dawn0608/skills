# Skills

## 技能清单

| 技能 | 适用场景 |
| --- | --- |
| [agent-browser](agent-browser/SKILL.md) | 用浏览器执行网页交互、截图和测试，通过本机 `agent-browser` CLI 按需加载与版本匹配的指南。 |
| [opencli-browser](opencli-browser/SKILL.md) | 通过 OpenCLI 操作你已登录的真实 Chrome：绑定当前标签页、检查页面、点击填表、抓取接口证据，以及管理标签页、标签组和窗口。 |
| [web-reverse](web-reverse/SKILL.md) | 复现网页数据请求，交付可独立运行的 Python HTTP 爬虫和原始响应样例。 |
| [find-skills](find-skills/SKILL.md) | 通过 `npx skills` 检索、安装和更新开放技能生态中的技能；浏览 [skills.sh](https://skills.sh/) 并按安装量与来源筛选。 |
| [skill-creator](skill-creator/SKILL.md) | 来自 [anthropics/skills](https://github.com/anthropics/skills)，创建、修改和评估技能；脚本依赖 PyYAML，评估与描述优化依赖 Claude Code CLI（`claude -p`）。 |
| [docx](docx/SKILL.md) | 来自 [anthropics/skills](https://github.com/anthropics/skills)，创建、读取、编辑和批注 Word（`.docx`）文档。 |
| [pdf](pdf/SKILL.md) | 来自 [anthropics/skills](https://github.com/anthropics/skills)，解析、合并、拆分、填表、OCR 和生成 PDF 文件。 |
| [pptx](pptx/SKILL.md) | 来自 [anthropics/skills](https://github.com/anthropics/skills)，读取、编辑与制作 PowerPoint（`.pptx`）演示文稿。 |
| [xlsx](xlsx/SKILL.md) | 来自 [anthropics/skills](https://github.com/anthropics/skills)，处理 Excel（`.xlsx`）/ CSV 表格、公式与格式整理。 |

## 多工具共享与上游同步

- **默认目录与链接规则**：所有跨工具共享技能默认统一克隆在 **`~/.agents/skills`** 作为唯一来源，不复制重复副本：
  - **Antigravity CLI** 与 **DeepSeek Harness**：原生自动加载 `~/.agents/skills`。
  - **Claude Code 及其他无法自动加载 `~/.agents/skills` 的工具**：在对应工具的 skills 目录位置建立链接指向 `~/.agents/skills`——
    - **macOS（软链）**：`ln -s "$HOME/.agents/skills" "<工具 skills 目录>"`（例如 Claude Code 为 `"$HOME/.claude/skills"`）；
    - **Windows PowerShell 7（目录 Junction，无需管理员权限）**：`New-Item -ItemType Junction -Path "<工具 skills 目录>" -Target "$env:USERPROFILE\.agents\skills"`（例如 Claude Code 为 `"$env:USERPROFILE\.claude\skills"`）；若需链接单个文件则使用 `New-Item -ItemType HardLink`。
- **上游自动同步**：所有在 `.provenance.json` 中标记为 `third-party` 的非自建技能均由 `.github/scripts/sync-third-party-skills.mjs` 统一从各自上游仓库同步并校验（手动同步运行 `node .github/scripts/sync-third-party-skills.mjs`，校验运行 `--check`）；GitHub Actions 每周一自动检查并将有变更的第三方技能直接推送到 `main`，自建技能不受影响。

## 使用示例

安装后，在目标项目中开启新会话，点名技能并说明想要的结果。把下面的网址占位符换成实际页面地址。

> 请用 `web-reverse` 分析 `<公告列表网址>`，提取标题、发布日期和详情链接，交付可运行的 Python HTTP 脚本和前两页的原始响应样例。

- `web-reverse` 用 `uv` 管理生成的 Python 脚本和依赖。 [Python HTTP 交付说明](web-reverse/references/python-http-delivery.md)
