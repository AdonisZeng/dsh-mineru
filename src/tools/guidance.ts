import type { ToolGuidance } from '@deepseek-ai/dsh-tools'

/** Shared model guidance for both PDF tools; rendered while either tool is callable. */
export const pdfToolGuidance: ToolGuidance = {
  section: 'tool:mineru',
  order: 'MCP_SERVERS',
  text: 'Use read_pdf or async_parse_pdf for any PDF the user provides or references, including @-mentioned paths, uploaded attachments, and attachment_id. Do not extract PDF content with the generic read tool, shell/Python, office/document_render tools, or a skill. Use a fallback only when these PDF tools report that they cannot read the document.',
}
