import { formatINR } from '@/lib/currency';
import { formatConfiguration } from '@/lib/properties/format-configuration';
import type { Property } from '@/types';

const POSSESSION_STATUS_LABELS: Record<string, string> = {
  ready_to_move: 'Ready to Move',
  under_construction: 'Under Construction',
  nearing_possession: 'Nearing Possession',
};

/**
 * Formats a Property listing into a clean, WhatsApp-ready brochure message
 * used by both the Properties share modal and the Inbox property picker.
 */
export function formatPropertyShareMessage(property: Property): string {
  const lines: string[] = [];
  lines.push(`🏡 *${property.title}*`);
  if (property.project_name || property.builder_name) {
    const sub = [property.project_name, property.builder_name]
      .filter(Boolean)
      .join(' by ');
    lines.push(`🏗️ ${sub}`);
  }
  if (property.location) {
    lines.push(`📍 *Location:* ${property.location}`);
  }
  if (property.price) {
    lines.push(`💰 *Price:* ${formatINR(property.price)}`);
  }

  const specs: string[] = [];
  const formattedConfig = formatConfiguration(
    property.configuration,
    property.bedrooms
  );
  if (formattedConfig) specs.push(formattedConfig);
  if (property.carpet_area) specs.push(`${property.carpet_area} sq ft`);
  if (property.facing) specs.push(`${property.facing} Facing`);
  if (specs.length > 0) {
    lines.push(`📐 *Specs:* ${specs.join(' • ')}`);
  }

  if (property.possession_status) {
    lines.push(
      `⏳ *Status:* ${POSSESSION_STATUS_LABELS[property.possession_status] || property.possession_status}`
    );
  }

  if (property.rera_id) {
    lines.push(`📜 *RERA Reg:* ${property.rera_id}`);
  }

  if (property.tags && property.tags.length > 0) {
    lines.push(`✨ *Highlights:* ${property.tags.join(', ')}`);
  }

  lines.push('');
  lines.push(
    'Would you like to schedule an exclusive site visit? Reply to this message or let us know your preferred time!'
  );

  return lines.join('\n');
}
