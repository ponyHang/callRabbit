import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { KnowledgeRepo } from '../../../database/repositories/knowledge.repository'

const def: ToolDefinition = {
  name: 'knowledge_search',
  description: 'Search local knowledge base and return the most relevant passages.',
  category: 'memory',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Search keywords or natural-language query.'
      },
      max_results: {
        type: 'number',
        description: 'Maximum number of results to return. Default is 5.'
      }
    },
    required: ['query']
  }
}

interface CombinedResult {
  title: string
  tags: string
  preview: string
  category?: string
  score?: number
}

export function registerKnowledgeSearchTool(): void {
  registerTool(def, async (args: Record<string, any>) => {
    const query = typeof args.query === 'string' ? args.query.trim() : ''
    const maxResults = Math.max(1, Number(args.max_results ?? 5) || 5)
    if (!query) {
      return 'Please provide a non-empty query.'
    }

    const lexicalResults = KnowledgeRepo.search(query)
    const vectorHits = KnowledgeRepo.searchByVector(query, Math.max(3, maxResults))
    const combined = new Map<string, CombinedResult>()

    for (const item of lexicalResults) {
      combined.set(item.id, {
        title: item.title,
        tags: item.tags,
        preview: item.content.length > 320 ? `${item.content.slice(0, 320)}...` : item.content
      })
    }

    for (const hit of vectorHits) {
      const existing = combined.get(hit.item.id)
      if (existing) {
        combined.set(hit.item.id, {
          ...existing,
          category: hit.category,
          score: Math.max(existing.score ?? 0, hit.score)
        })
        continue
      }

      combined.set(hit.item.id, {
        title: hit.item.title,
        tags: hit.item.tags,
        preview: hit.snippet,
        category: hit.category,
        score: hit.score
      })
    }

    const results = Array.from(combined.values())
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, maxResults)

    if (results.length === 0) {
      return `No knowledge items matched "${query}".`
    }

    const lines = results.map((item, index) => {
      const tagLine = item.tags ? `\n  Tags: ${item.tags}` : ''
      const categoryLine = item.category ? `\n  Category: ${item.category}` : ''
      const scoreLine = typeof item.score === 'number' ? `\n  Relevance: ${item.score.toFixed(3)}` : ''
      return `### ${index + 1}. ${item.title}${tagLine}${categoryLine}${scoreLine}\n\n${item.preview}`
    })

    return `Knowledge search results (${results.length}):\n\n${lines.join('\n\n---\n\n')}`
  })
}
