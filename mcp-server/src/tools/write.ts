// ============================================================
// Write tools — registered only when WACRM_ENABLE_WRITES is set.
//
// These change data or send a WhatsApp message. They are gated so a
// read-only deployment never exposes them to the model at all. (The
// API key's scopes are still enforced server-side; a call without the
// right scope returns a clean `forbidden` error.)
// ============================================================

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { WacrmClient } from '../client.js';
import { handle, jsonResult } from './shared.js';

const templateSchema = z
  .object({
    name: z.string().describe('Meta-approved template name.'),
    language: z.string().describe('Template language code, e.g. "en_US".'),
    params: z
      .array(z.string())
      .optional()
      .describe('Positional body variables, in order.'),
  })
  .describe('Template payload — required when type is "template".');

export function registerWriteTools(
  server: McpServer,
  client: WacrmClient
): void {
  server.registerTool(
    'send_message',
    {
      title: 'Send WhatsApp message',
      description:
        'Send a WhatsApp message to a phone number (E.164, e.g. +14155550123). The contact and conversation are found-or-created automatically. Use type "text" for a free-form message (only valid inside the 24-hour customer-service window), or "template" to send an approved template (required to open a new conversation). Media types (image/video/document/audio) require a media_url. This sends a real message to a real person — confirm the recipient and content with the user before calling.',
      inputSchema: {
        to: z
          .string()
          .describe(
            'Recipient phone number in E.164 format, e.g. +14155550123.'
          ),
        type: z
          .enum(['text', 'template', 'image', 'video', 'document', 'audio'])
          .default('text')
          .describe('Message type. Defaults to "text".'),
        text: z
          .string()
          .optional()
          .describe(
            'Message body for "text", or the caption for a media type.'
          ),
        media_url: z
          .string()
          .url()
          .optional()
          .describe(
            'Publicly reachable URL of the media file (required for media types).'
          ),
        filename: z
          .string()
          .optional()
          .describe('File name for a "document" send.'),
        template: templateSchema.optional(),
        reply_to_message_id: z
          .string()
          .optional()
          .describe(
            'Optional id of a message in the same conversation to reply to.'
          ),
      },
      annotations: {
        title: 'Send WhatsApp message',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async (args) => jsonResult(await client.sendMessage(args)))
  );

  server.registerTool(
    'create_contact',
    {
      title: 'Create contact',
      description:
        'Create a contact by phone number (E.164, required). Find-or-create: if a contact with that phone already exists it is returned unchanged. Optional: name, email, company, and tags (tag names, created if missing).',
      inputSchema: {
        phone: z
          .string()
          .describe('Phone number in E.164 format, e.g. +14155550123.'),
        name: z.string().optional(),
        email: z.string().email().optional(),
        company: z.string().optional(),
        tags: z
          .array(z.string())
          .optional()
          .describe('Tag names; created if they do not exist.'),
      },
      annotations: {
        title: 'Create contact',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async (args) => jsonResult(await client.createContact(args)))
  );

  server.registerTool(
    'update_contact',
    {
      title: 'Update contact',
      description:
        'Update an existing contact. Only the fields you pass are changed. Pass tags (an array of tag names) to replace the contact’s tags entirely.',
      inputSchema: {
        id: z.string().describe('Contact id.'),
        name: z.string().optional(),
        email: z.string().email().optional(),
        company: z.string().optional(),
        tags: z
          .array(z.string())
          .optional()
          .describe('Replaces the contact’s tags.'),
      },
      annotations: {
        title: 'Update contact',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async ({ id, ...body }) =>
      jsonResult(await client.updateContact(id, body))
    )
  );

  server.registerTool(
    'create_property',
    {
      title: 'Create property',
      description:
        'Create a real estate property listing (requires properties:write scope).',
      inputSchema: {
        title: z.string().describe('Property listing title.'),
        location: z.string().optional().describe('Locality or city.'),
        price: z.number().nonnegative().optional().describe('Price in INR.'),
        property_type: z.string().optional(),
        configuration: z
          .string()
          .optional()
          .describe('e.g. 2BHK, 3BHK, Villa, Plot.'),
        bedrooms: z.number().int().nonnegative().optional(),
        rera_id: z.string().optional().describe('RERA registration number.'),
        project_name: z.string().optional(),
        builder_name: z.string().optional(),
        tags: z.array(z.string()).optional(),
      },
      annotations: {
        title: 'Create property',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async (args) => jsonResult(await client.createProperty(args)))
  );

  server.registerTool(
    'update_property',
    {
      title: 'Update property',
      description: 'Update an existing property listing by id.',
      inputSchema: {
        id: z.string().describe('Property id.'),
        title: z.string().optional(),
        location: z.string().optional(),
        price: z.number().nonnegative().optional(),
        configuration: z.string().optional(),
        rera_id: z.string().optional(),
        tags: z.array(z.string()).optional(),
      },
      annotations: {
        title: 'Update property',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async ({ id, ...body }) =>
      jsonResult(await client.updateProperty(id, body))
    )
  );

  server.registerTool(
    'create_site_visit',
    {
      title: 'Create site visit',
      description:
        'Schedule a property site visit for a contact (requires site_visits:write scope).',
      inputSchema: {
        contact_id: z.string().uuid().describe('Contact UUID.'),
        property_id: z.string().uuid().optional().describe('Property UUID.'),
        scheduled_at: z
          .string()
          .datetime()
          .optional()
          .describe('ISO-8601 date-time for the visit.'),
        status: z
          .enum(['pending', 'confirmed', 'completed', 'no_show', 'rescheduled'])
          .optional(),
        pickup_required: z.boolean().optional(),
        pickup_location: z.string().optional(),
        notes: z.string().optional(),
      },
      annotations: {
        title: 'Create site visit',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async (args) => jsonResult(await client.createSiteVisit(args)))
  );

  server.registerTool(
    'update_site_visit',
    {
      title: 'Update site visit',
      description: 'Update a scheduled site visit status, time, or notes.',
      inputSchema: {
        id: z.string().describe('Site visit id.'),
        status: z
          .enum(['pending', 'confirmed', 'completed', 'no_show', 'rescheduled'])
          .optional(),
        scheduled_at: z.string().datetime().optional(),
        notes: z.string().optional(),
      },
      annotations: {
        title: 'Update site visit',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async ({ id, ...body }) =>
      jsonResult(await client.updateSiteVisit(id, body))
    )
  );

  server.registerTool(
    'create_webhook',
    {
      title: 'Create webhook endpoint',
      description:
        'Register an HTTPS outbound webhook endpoint for CRM events (requires webhooks:manage scope).',
      inputSchema: {
        url: z.string().url().describe('HTTPS webhook destination URL.'),
        events: z
          .array(z.string())
          .min(1)
          .describe('Event names to subscribe to.'),
      },
      annotations: {
        title: 'Create webhook endpoint',
        readOnlyHint: false,
        openWorldHint: true,
      },
    },
    handle(async (args) => jsonResult(await client.createWebhook(args)))
  );

  server.registerTool(
    'delete_webhook',
    {
      title: 'Delete webhook endpoint',
      description: 'Remove an outbound webhook endpoint by id.',
      inputSchema: {
        id: z.string().describe('Webhook endpoint id.'),
      },
      annotations: {
        title: 'Delete webhook endpoint',
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
      },
    },
    handle(async ({ id }) => jsonResult(await client.deleteWebhook(id)))
  );
}
