import type { ToolDefinition, ToolResult } from '../../../../shared/types'
import { PlatformRepo } from '../../../database/repositories'
import { logger } from '../../../../shared/utils/logger'
import { registerTool } from '../tool-registry'

const TAG = 'PlatformQueryTool'

const platformQueryTool: ToolDefinition = {
  name: 'platform_query',
  description: '查询已安装的第三方平台（如 CoPaw、OpenClaw）的状态和能力。可以查看哪些平台已安装、支持哪些功能和模型。',
  inputSchema: {
    type: 'object',
    properties: {
      platformName: {
        type: 'string',
        description: '平台名称（可选）。如果提供，返回该平台的详细信息；否则返回所有已安装平台的列表',
        enum: ['copaw', 'openclaw']
      }
    }
  },
  requiresApproval: false,
  category: 'integration',
  handler: async (args: any): Promise<ToolResult> => {
    try {
      const { platformName } = args

      if (platformName) {
        // Query specific platform
        const platform = PlatformRepo.getByName(platformName)

        if (!platform) {
          return {
            success: false,
            error: `平台 ${platformName} 不存在`
          }
        }

        const statusText = platform.status === 'installed' ? '已安装' : '未安装'
        const capabilities = platform.config?.capabilities || []
        const models = platform.config?.supportedModels || []
        const features = platform.config?.features || []

        return {
          success: true,
          output: JSON.stringify({
            name: platform.displayName,
            status: statusText,
            description: platform.description,
            website: platform.website,
            apiEndpoint: platform.apiEndpoint,
            features,
            supportedModels: models,
            capabilities,
            installedAt: platform.installedAt ? new Date(platform.installedAt).toLocaleString('zh-CN') : null
          }, null, 2)
        }
      } else {
        // List all platforms
        const allPlatforms = PlatformRepo.list()
        const installedPlatforms = allPlatforms.filter(p => p.status === 'installed')

        if (installedPlatforms.length === 0) {
          return {
            success: true,
            output: '当前没有已安装的第三方平台。可以前往"平台中心"安装 CoPaw 或 OpenClaw。'
          }
        }

        const platformList = installedPlatforms.map(p => ({
          name: p.displayName,
          description: p.description,
          capabilities: p.config?.capabilities || [],
          supportedModels: p.config?.supportedModels || [],
          installedAt: new Date(p.installedAt!).toLocaleString('zh-CN')
        }))

        return {
          success: true,
          output: JSON.stringify({
            totalInstalled: installedPlatforms.length,
            platforms: platformList
          }, null, 2)
        }
      }
    } catch (error: any) {
      logger.error(TAG, 'Platform query failed:', error)
      return {
        success: false,
        error: error.message || '查询平台信息失败'
      }
    }
  }
}

export function registerPlatformQueryTool(): void {
  registerTool(platformQueryTool, async (args) => {
    const result = await platformQueryTool.handler!(args)
    if (!result.success) {
      throw new Error(result.error || 'Platform query failed')
    }
    return result.output
  })
}
