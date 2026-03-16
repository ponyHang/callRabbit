import * as os from 'os'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'

const systemInfoDef: ToolDefinition = {
  name: 'system_info',
  description: 'Get current system information including OS, CPU, memory usage, uptime, and more.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {
      sections: {
        type: 'array',
        items: { type: 'string', enum: ['os', 'cpu', 'memory', 'network', 'uptime', 'all'] },
        description: 'Which sections of system info to return. Defaults to "all".'
      }
    }
  }
}

async function systemInfoHandler(args: Record<string, unknown>): Promise<string> {
  const sections = (args.sections as string[]) || ['all']
  const showAll = sections.includes('all')
  const lines: string[] = []

  if (showAll || sections.includes('os')) {
    lines.push('## Operating System')
    lines.push(`- Platform: ${os.platform()}`)
    lines.push(`- Release: ${os.release()}`)
    lines.push(`- Architecture: ${os.arch()}`)
    lines.push(`- Hostname: ${os.hostname()}`)
    lines.push(`- User: ${os.userInfo().username}`)
    lines.push('')
  }

  if (showAll || sections.includes('cpu')) {
    const cpus = os.cpus()
    lines.push('## CPU')
    lines.push(`- Model: ${cpus[0]?.model || 'Unknown'}`)
    lines.push(`- Cores: ${cpus.length}`)
    lines.push('')
  }

  if (showAll || sections.includes('memory')) {
    const totalMem = os.totalmem()
    const freeMem = os.freemem()
    const usedMem = totalMem - freeMem
    lines.push('## Memory')
    lines.push(`- Total: ${(totalMem / 1024 / 1024 / 1024).toFixed(1)} GB`)
    lines.push(`- Used: ${(usedMem / 1024 / 1024 / 1024).toFixed(1)} GB`)
    lines.push(`- Free: ${(freeMem / 1024 / 1024 / 1024).toFixed(1)} GB`)
    lines.push(`- Usage: ${((usedMem / totalMem) * 100).toFixed(1)}%`)
    lines.push('')
  }

  if (showAll || sections.includes('network')) {
    const nets = os.networkInterfaces()
    lines.push('## Network Interfaces')
    for (const [name, addrs] of Object.entries(nets)) {
      if (!addrs) continue
      for (const addr of addrs) {
        if (addr.family === 'IPv4' && !addr.internal) {
          lines.push(`- ${name}: ${addr.address}`)
        }
      }
    }
    lines.push('')
  }

  if (showAll || sections.includes('uptime')) {
    const uptimeSecs = os.uptime()
    const hours = Math.floor(uptimeSecs / 3600)
    const minutes = Math.floor((uptimeSecs % 3600) / 60)
    lines.push('## Uptime')
    lines.push(`- ${hours}h ${minutes}m`)
    lines.push('')
  }

  return lines.join('\n')
}

export function registerSystemInfoTool(): void {
  registerTool(systemInfoDef, systemInfoHandler)
}
