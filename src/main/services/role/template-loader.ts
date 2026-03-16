import { readFileSync, readdirSync, existsSync } from 'fs'
import { join, basename, extname } from 'path'
import { logger } from '../../../shared/utils/logger'
import { resolveBuiltinResourceDir } from '../hub/builtin-resource-dir'

const TAG = 'TemplateLoader'

/** Descriptor for a discovered template file */
export interface TemplateInfo {
  name: string
  file: string
  content: string
}

/**
 * Read a markdown template file from disk.
 *
 * @param filePath Absolute path to the .md template file.
 * @returns The raw file content as a string.
 * @throws If the file does not exist or cannot be read.
 */
export function loadTemplateFile(filePath: string): string {
  if (!existsSync(filePath)) {
    throw new Error(`Template file not found: ${filePath}`)
  }
  return readFileSync(filePath, 'utf-8')
}

/**
 * Replace `{{variableName}}` placeholders in a template with concrete values.
 *
 * Unmatched placeholders are left as-is so downstream code can detect them.
 *
 * @param template  The raw template string.
 * @param variables A map of variable names to their replacement values.
 * @returns The interpolated template.
 */
export function interpolateTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    return Object.prototype.hasOwnProperty.call(variables, key)
      ? variables[key]
      : match
  })
}

/**
 * Resolve the path to the built-in templates directory.
 *
 * In development this resolves to `<project>/resources/templates`; in
 * production it prefers the packaged app bundle so built-in prompts are kept
 * inside `app.asar` whenever possible.
 */
function getTemplatesDir(): string {
  return resolveBuiltinResourceDir('templates')
}

/**
 * Scan the built-in templates directory and return metadata for each template.
 *
 * @returns An array of template descriptors (name, file path, content).
 */
export function listBuiltinTemplates(): TemplateInfo[] {
  const dir = getTemplatesDir()

  if (!existsSync(dir)) {
    logger.warn(TAG, `Templates directory not found: ${dir}`)
    return []
  }

  try {
    const files = readdirSync(dir).filter((f) => extname(f).toLowerCase() === '.md')

    return files.map((file) => {
      const filePath = join(dir, file)
      const content = readFileSync(filePath, 'utf-8')
      const name = basename(file, '.md')
      return { name, file: filePath, content }
    })
  } catch (error) {
    logger.error(TAG, 'Failed to list builtin templates:', error)
    return []
  }
}
