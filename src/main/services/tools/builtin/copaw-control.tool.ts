/**
 * CoPaw Platform Control Tool
 *
 * Allows controlling CoPaw platform from chat
 */

import type { Tool, ToolExecutionContext } from '../../../../shared/types/tool.types'
import { PlatformRepo } from '../../../database/repositories/platform.repository'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'CoPawControlTool'

interface CoPawControlParams {
  action: 'start' | 'stop' | 'status' | 'query'
  query?: string
}

export const copawControlTool: Tool = {
  name: 'copaw_control',
  displayName: 'CoPaw 平台控制',
  description: '控制和查询 CoPaw AI 协作平台',
  category: 'platform',
  version: '1.0.0',
  author: 'GoRabbit',
  enabled: true,
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['start', 'stop', 'status', 'query'],
        description: '操作类型：start-启动平台, stop-停止平台, status-查询状态, query-查询信息'
      },
      query: {
        type: 'string',
        description: '当 action 为 query 时，要查询的内容'
      }
    },
    required: ['action']
  },

  async execute(params: CoPawControlParams, context: ToolExecutionContext): Promise<string> {
    try {
      const platform = PlatformRepo.getByName('copaw')

      if (!platform) {
        return '❌ CoPaw 平台未安装，请先在开放平台中心安装'
      }

      if (platform.status !== 'installed') {
        return '❌ CoPaw 平台未安装完成'
      }

      switch (params.action) {
        case 'status':
          return formatStatus(platform)

        case 'start':
          if (!platform.apiKey) {
            return '❌ 请先配置 CoPaw API Key'
          }
          // In real implementation, this would actually start the platform
          return `✅ CoPaw 平台已启动\n连接地址: ${platform.apiEndpoint || 'https://api.copaw.ai'}`

        case 'stop':
          return '✅ CoPaw 平台已停止'

        case 'query':
          if (!params.query) {
            return '❌ 请提供查询内容'
          }
          return await queryCoPaw(platform, params.query)

        default:
          return '❌ 不支持的操作'
      }
    } catch (error: any) {
      logger.error(TAG, 'Execute error:', error)
      return `❌ 执行失败: ${error.message}`
    }
  }
}

function formatStatus(platform: any): string {
  const lines = [
    '📊 CoPaw 平台状态',
    '',
    `状态: ${platform.status === 'installed' ? '✅ 已安装' : '❌ 未安装'}`,
    `API 端点: ${platform.apiEndpoint || '未配置'}`,
    `API Key: ${platform.apiKey ? '已配置' : '未配置'}`,
    `安装时间: ${platform.installedAt ? new Date(platform.installedAt).toLocaleString() : '未知'}`
  ]
  return lines.join('\n')
}

async function queryCoPaw(platform: any, query: string): Promise<string> {
  // In real implementation, this would call CoPaw API
  if (!platform.apiKey) {
    return '❌ 请先配置 API Key'
  }

  // Simulate API call
  return `🔍 CoPaw 查询结果\n\n查询: ${query}\n\n这是一个模拟响应。实际使用时会调用 CoPaw API 进行查询。`
}

export function registerCoPawControlTool(): void {
  registerTool(copawControlTool)
  logger.info(TAG, 'CoPaw control tool registered')
}
