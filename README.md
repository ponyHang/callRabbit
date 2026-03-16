<div align="center">

<img src="resources/assets/GoRabbitLogo.png" width="96" alt="CallRabbit Logo" />

# CallRabbit

**v1.2.6 本地优先的 AI Agent 工作台**

_智能数字大脑，触手可及的流动感。独立思考、环境自适应、无缝融入你的工作流。_

CallRabbit 原名 GoRabbit。CallRabbit 是开源的、基于 GoRabbit 的简化版，面向想了解 agent 产品、定制本地化应用的伙伴学习使用，同时集成 OPC、COPAW 及最新 AI 生态。我们会持续迭代，也欢迎大家一起来提建议，完善我们的产品和生态。

[使用文档](https://gorabbit.han391904.workers.dev/GoRabbit%E4%BD%BF%E7%94%A8%E6%96%87%E6%A1%A3)

[![Version](https://img.shields.io/badge/version-v1.2.6-111827?style=flat-square)](.)
[![Electron](https://img.shields.io/badge/Electron-33-47848f?style=flat-square&logo=electron)](.)
[![Vue](https://img.shields.io/badge/Vue-3-42b883?style=flat-square&logo=vuedotjs)](.)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript)](.)
[![License](https://img.shields.io/badge/license-MIT-16a34a?style=flat-square)](.)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-64748b?style=flat-square)](.)

</div>

---

## 产品定位

CallRabbit 是一款本地优先的 AI Agent 桌面应用。当前版本已经不再只是“聊天 + 角色 + 记忆”的轻量客户端，而是围绕 **Chat、Skill、Agent、Workflow、Knowledge、Integration、MCP** 形成的一套完整 AI 工作台。

它既可以是一个多模型桌面对话入口，也可以是一个可安装技能、创建智能体、编排工作流、接入外部消息通道、管理知识与记忆的本地 Agent 平台。

---

## v1.2.6 当前版本亮点

- **Chat 三种协作模式**：支持 `单 Agent`、`自动调度`、`Decade 模式`，复杂任务可拆成多智能体步骤执行。
- **@ 提及智能体**：在输入框中直接 `@AgentName`，快速点名某个 Agent 参与当前任务。
- **附件能力升级**：支持文件选择上传、剪贴板粘贴上传、图片本地预览、文本附件预览，单文件限制为 **50MB**。
- **工具执行更透明**：聊天区可实时看到工具调用卡片、审批状态、任务规划卡片和工作流执行进度。
- **自主操作开关**：可按会话开启“自主操作”，减少人工审批干预。
- **技能体系更完整**：支持查看、启停、导入 `SKILL.md` / 技能文件夹，并接入 Skills Hub。
- **Agent Studio 已成型**：支持创建、编辑、启停、删除本地 Agent，也可从 Agent Hub 或链接直接安装。
- **工作流可视化编排**：支持 `开始 / Webhook / Agent / 技能 / 条件 / 结束` 节点，并可查看执行轨迹。
- **知识库已接入检索链路**：支持训练 `.txt`、`.md`、`.markdown`、`.docx` 文件并向量化入库。
- **集成中心统一化**：消息平台集成、MCP 扩展接入、机器人启动与主动推送集中在同一页面管理。
- **设置项显著扩展**：支持主题预设、语言切换、顶部时钟、托盘驻留、存储根目录、自学习、默认模型、数据导入导出。

---

## 能力概览

| 模块 | 说明 |
|------|------|
| Chat 工作台 | 多会话、流式输出、Markdown 渲染、工具卡片、任务规划、附件上传、`@Agent` 协作 |
| Skills / Agent | Skills Hub、`SKILL.md` 导入、Agent Studio、Agent Hub、角色切换 |
| Workflow / 调度 | 可视化节点编排、执行轨迹、调度中心、计划查询、定时任务 |
| Knowledge / Memory | 多层记忆、知识库训练、向量检索、`knowledge_search` 注入执行链路 |
| Integration / MCP | 钉钉、飞书、企业微信、Telegram、Slack、Discord、MCP Server 接入 |
| 安全 / 设置 | 工具审批、自主操作、设置向导、自学习、托盘、主题、存储根目录 |

### 常用内置工具能力

| 类别 | 代表能力 |
|------|----------|
| 浏览器 / 网络 | `web_fetch`、`screenshot`、`open_url` |
| 文件系统 | `file_read`、`file_write`、`file_list`、`file_search`、`file_tree`、`open_path` |
| 系统 | `shell_exec`、`system_info`、`desktop_notify` |
| 记忆 / 知识 | `memory_search`、`memory_save`、`memory_delete`、`knowledge_search` |
| 外部消息 | `send_message` |
| 调度 / 计划 | `agent_dispatch`、`plan_query`、`plan_cancel`、`task_schedule` |
| 工作流 | `workflow_list`、`workflow_create`、`workflow_trigger` |
| MCP | `mcp_server_list`、`mcp_server_install`、`mcp_server_refresh`、`mcp_server_remove` |
| 文档 / 媒体 | `ppt_generate_html`、`video_render_remotion` |

### 当前内置资源

- `resources/skills/` 内置技能目录：8 个
- 推荐技能包：3 个
- `resources/agents/` 内置 Agent 目录：8 个
- 推荐 Agent 包：8 个
- 示例工作流：3 个

---

## 为什么适合做本地 AI 工作台

- **可视化拼装链路完整**：从 Chat、角色、技能、Agent、工作流、知识库、集成、MCP 到安全检测，基本都能在界面里直接配置、串联和观察结果。
- **Chat 与自动化是打通的**：对话里可直接 `@Agent`、看工具调用卡片、审批状态和规划步骤，再把稳定流程沉淀成工作流或调度任务。
- **本地优先但不封闭**：既能接主流模型供应商，也能接本地 Ollama、外部消息通道、MCP 和知识库。
- **适合做产品化原型**：比“只跑一个 Agent”更进一步，适合快速验证界面、协作链路、审批与交付体验。

如果你主要使用 **Ollama 本地模型**、本地知识库和本地技能，CallRabbit 可以在离线或弱联网环境下工作。

---

## 系统要求

| 项目 | 建议要求 |
|------|----------|
| 操作系统 | Windows 10+、macOS 10.15+、主流 Linux 桌面环境 |
| Node.js | 18 或以上 |
| 包管理器 | `pnpm` 8+ |
| 内存 | 至少 4 GB，复杂多 Agent / 工作流任务建议 8 GB+ |
| 磁盘 | 至少 1 GB 可用空间 |
| 网络 | 使用云端模型、在线 Skills/Agent Hub、Webhook/MCP 时需要网络 |

---

## 快速开始

### 1. 获取项目

```bash
git clone https://gitee.com/lightning-park/go-rabbit.git
cd go-rabbit
```

### 2. 安装与运行

```bash
pnpm install
pnpm dev
```

### 3. 构建与打包

```bash
pnpm build
pnpm typecheck

pnpm package:win
pnpm package:mac
pnpm package:linux
```

### 4. 首次使用建议

1. 打开 **设置向导**，先完成环境检查。
2. 在 **模型配置** 中添加 OpenAI / Claude / DeepSeek / Ollama / 自定义供应商。
3. 在 **设置中心** 选择默认模型。
4. 进入 **Chat** 页面，选择协作模式并开始对话。
5. 继续体验 `@Agent`、附件上传、技能安装、知识库训练和机器人集成。

---

## 文档入口

- [完整使用文档（Markdown）](./GoRabbit使用文档.md)
- [完整使用文档（HTML）](./GoRabbit使用文档.html)
- [产品介绍页](./index.html)

---

## 项目结构

```text
src/
├─ main/       Electron main 进程
├─ preload/    Electron preload
└─ renderer/   Vue 前端界面

resources/
├─ agents/     内置 Agent 资源
├─ skills/     内置 Skill 资源
└─ templates/  角色与提示模板
```

---

## 技术栈

| 层次 | 技术 |
|------|------|
| 桌面框架 | Electron 33 |
| 前端 | Vue 3 + Pinia + TypeScript |
| 构建工具 | electron-vite |
| 数据存储 | SQLite (`better-sqlite3`) |
| AI 接口 | OpenAI 兼容接口 / Anthropic / DeepSeek / Ollama |
| 文本渲染 | Marked + highlight.js |

---

## 开源协议

CallRabbit 基于 **MIT** 协议开源。