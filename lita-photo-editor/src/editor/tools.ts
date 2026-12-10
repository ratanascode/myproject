import type { IconName } from '../components/Icon'
import type { ToolId } from './types'

export const TOOLS: Array<{ id: ToolId; label: string; icon: IconName }> = [
  { id: 'crop', label: 'Crop', icon: 'crop' },
  { id: 'adjust', label: 'Adjust', icon: 'adjust' },
  { id: 'filters', label: 'Filters', icon: 'filters' },
  { id: 'portrait', label: 'Portrait', icon: 'portrait' },
  { id: 'ai', label: 'AI tools', icon: 'ai' },
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'stickers', label: 'Stickers', icon: 'stickers' },
  { id: 'collage', label: 'Collage', icon: 'collage' },
]

export const TOOL_IDS = new Set<string>(TOOLS.map((t) => t.id))
