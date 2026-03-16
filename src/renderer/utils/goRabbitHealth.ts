import type { Integration, McpServerConfig } from '../../shared/types'

export type GoRabbitHealthStatus = 'healthy' | 'attention' | 'critical'

export interface BotRuntimeStatus {
  status: string
  lastHeartbeat: number
}

export type BotRuntimeMap = Record<string, BotRuntimeStatus>

export interface GoRabbitHealthSnapshot {
  status: GoRabbitHealthStatus
  label: string
  hint: string
  detail: string
}

function isBotIntegration(item: Integration): boolean {
  return item.type === 'dingtalk' || item.type === 'feishu'
}

function buildDetail(parts: string[], fallback: string): string {
  const filtered = parts.filter(Boolean)
  return filtered.length ? filtered.join(' · ') : fallback
}

export function evaluateGoRabbitHealth(
  integrations: Integration[],
  mcpServers: McpServerConfig[],
  botStatusMap: BotRuntimeMap
): GoRabbitHealthSnapshot {
  const activeIntegrations = integrations.filter(item => item.isActive)
  const connectedIntegrations = activeIntegrations.filter(item => item.lastStatus === 'ok').length
  const platformErrorCount = activeIntegrations.filter(item => item.lastStatus === 'error').length
  const platformPendingCount = activeIntegrations.filter(item => !item.lastStatus).length

  const enabledMcpServers = mcpServers.filter(server => server.enabled !== false)
  const readyMcpCount = enabledMcpServers.filter(server => server.status === 'ready').length
  const mcpErrorCount = enabledMcpServers.filter(server => server.status === 'error').length
  const mcpWaitingCount = enabledMcpServers.filter(server => !server.status || server.status === 'connecting' || server.status === 'stopped').length

  const botIntegrations = activeIntegrations.filter(isBotIntegration)
  const botStatuses = botIntegrations.map(item => botStatusMap[item.id]?.status ?? 'stopped')
  const botRunningCount = botStatuses.filter(status => status === 'running').length
  const botErrorCount = botStatuses.filter(status => status === 'error').length
  const botWaitingCount = botStatuses.filter(status => status === 'connecting' || status === 'stopped').length

  const configuredCount = activeIntegrations.length + enabledMcpServers.length
  const hardFailureCount = platformErrorCount + mcpErrorCount + botErrorCount
  const softIssueCount = platformPendingCount + mcpWaitingCount + botWaitingCount

  let status: GoRabbitHealthStatus
  let label: string
  let hint: string
  let detail: string

  if (hardFailureCount > 0) {
    status = 'critical'
    label = '异常'
    hint = '检测到异常节点，建议优先检查平台凭证、机器人进程或 MCP 错误日志。'
    detail = buildDetail(
      [
        platformErrorCount ? `${platformErrorCount} 个平台异常` : '',
        botErrorCount ? `${botErrorCount} 个机器人异常` : '',
        mcpErrorCount ? `${mcpErrorCount} 个 MCP 异常` : ''
      ],
      '接入层存在异常节点'
    )
  } else if (configuredCount === 0) {
    status = 'attention'
    label = '需关注'
    hint = '尚未配置平台入口或 MCP 扩展，接入后这里会汇总整体健康情况。'
    detail = '尚未接入任何平台或工具'
  } else if (
    softIssueCount > 0 ||
    (activeIntegrations.length > 0 && connectedIntegrations < activeIntegrations.length) ||
    (enabledMcpServers.length > 0 && readyMcpCount < enabledMcpServers.length) ||
    (botIntegrations.length > 0 && botRunningCount < botIntegrations.length)
  ) {
    status = 'attention'
    label = '需关注'
    hint = '部分入口仍在连接、未测试或未启动，可继续补齐运行链路。'
    detail = buildDetail(
      [
        activeIntegrations.length ? `平台 ${connectedIntegrations}/${activeIntegrations.length} 连通` : '',
        botIntegrations.length ? `机器人 ${botRunningCount}/${botIntegrations.length} 在线` : '',
        enabledMcpServers.length ? `MCP ${readyMcpCount}/${enabledMcpServers.length} 就绪` : ''
      ],
      '部分接入项仍待完成联通'
    )
  } else {
    status = 'healthy'
    label = '健康'
    hint = '所有已启用的平台、机器人与 MCP 扩展都处于可用状态。'
    detail = buildDetail(
      [
        activeIntegrations.length ? `${activeIntegrations.length} 个平台入口可用` : '',
        botIntegrations.length ? `${botRunningCount} 个机器人在线` : '',
        enabledMcpServers.length ? `${readyMcpCount} 个 MCP 已就绪` : ''
      ],
      '接入层状态稳定'
    )
  }

  return { status, label, hint, detail }
}
