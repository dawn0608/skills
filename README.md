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

- 本仓库直接克隆至 `~/.agents/skills` 后，**Antigravity CLI** 与 **DeepSeek Harness** 原生读取，**Claude Code** 通过目录链接（macOS：`ln -s ~/.agents/skills ~/.claude/skills`；Windows PowerShell：`New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\skills" -Target "$env:USERPROFILE\.agents\skills"`）共享同一份技能。
- `docx`、`pdf`、`pptx`、`xlsx` 与 `skill-creator` 统一通过 `.github/scripts/sync-anthropic-skills.mjs` 从 [anthropics/skills](https://github.com/anthropics/skills) 同步并校验（手动同步运行 `node .github/scripts/sync-anthropic-skills.mjs`，校验运行 `--check`）；GitHub Actions 每周一自动检测上游更新。

## 使用示例

安装后，在目标项目中开启新会话，点名技能并说明想要的结果。把下面的网址占位符换成实际页面地址。

> 请用 `web-reverse` 分析 `<公告列表网址>`，提取标题、发布日期和详情链接，交付可运行的 Python HTTP 脚本和前两页的原始响应样例。

- `web-reverse` 用 `uv` 管理生成的 Python 脚本和依赖。 [Python HTTP 交付说明](web-reverse/references/python-http-delivery.md)
