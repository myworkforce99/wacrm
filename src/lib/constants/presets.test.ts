import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PROPERTY_CONFIGURATIONS,
  normalizeBuyerIntent,
  normalizeConfigurationToken,
  CANONICAL_RE_PIPELINE_STAGES,
} from './real-estate';
import {
  STARTER_TEMPLATES,
  HINDI_STARTER_TEMPLATES,
} from '@/lib/whatsapp/templates-provision';
import {
  TEMPLATE_LIMITS,
  validateTemplatePayload,
} from '@/lib/whatsapp/template-validators';
import { AUTOMATION_TEMPLATES } from '@/lib/automations/templates';
import { validateStepsForActivation } from '@/lib/automations/validate';
import { interpolate } from '@/lib/automations/engine';
import { listFlowTemplates } from '@/lib/flows/templates';
import { validateFlowForActivation } from '@/lib/flows/validate';
import { parseVisitReplyIntent } from '@/lib/whatsapp/inbound-re-hooks';
import { calculateCostSheet } from '@/lib/pdf/types';

describe('real estate canonical constants', () => {
  it('normalizes legacy and spaced configuration tokens onto canonical values', () => {
    expect(normalizeConfigurationToken('3 BHK')).toBe('3BHK');
    expect(normalizeConfigurationToken('4 BHK')).toBe('4BHK');
    expect(normalizeConfigurationToken('3bhk_plus')).toBe('3BHK');
    expect(normalizeConfigurationToken('3BHK+')).toBe('3BHK');
    expect(normalizeConfigurationToken('{"bedrooms":3,"bathrooms":2}')).toBe(
      '3BHK'
    );
    expect(PROPERTY_CONFIGURATIONS).toContain(
      normalizeConfigurationToken('3BHK+')
    );
  });

  it('normalizes legacy AI buyer intents onto canonical options', () => {
    expect(normalizeBuyerIntent('Self Use')).toBe('End Use');
    expect(normalizeBuyerIntent('buy')).toBe('End Use');
    expect(normalizeBuyerIntent('Rental')).toBe('Rental Yield');
    expect(normalizeBuyerIntent('Investment')).toBe('Investment');
    expect(normalizeBuyerIntent('unknown')).toBeNull();
  });

  it('uses Booking / Token Paid as the final canonical pipeline stage', () => {
    expect(CANONICAL_RE_PIPELINE_STAGES[0].name).toBe('New');
    expect(
      CANONICAL_RE_PIPELINE_STAGES[CANONICAL_RE_PIPELINE_STAGES.length - 1].name
    ).toBe('Booking / Token Paid');
  });
});

describe('Meta starter templates & Hindi variants', () => {
  it('ensures all English and Hindi starter templates pass Meta validation', () => {
    for (const tpl of [...STARTER_TEMPLATES, ...HINDI_STARTER_TEMPLATES]) {
      expect(() => validateTemplatePayload(tpl)).not.toThrow();
      expect(TEMPLATE_LIMITS.nameRegex.test(tpl.name)).toBe(true);
    }
  });

  it('classifies re_engage_checkin as Marketing and wires quick-reply buttons on site_visit_reminder', () => {
    const reEngage = STARTER_TEMPLATES.find(
      (t) => t.name === 're_engage_checkin'
    );
    expect(reEngage?.category).toBe('Marketing');

    const reminder = STARTER_TEMPLATES.find(
      (t) => t.name === 'site_visit_reminder'
    );
    expect(reminder?.buttons?.map((b) => b.text)).toEqual([
      'Confirm Visit',
      'Reschedule',
    ]);
    expect(parseVisitReplyIntent({ inboundText: 'Confirm Visit' })).toEqual({
      action: 'confirm',
    });
    expect(parseVisitReplyIntent({ inboundText: 'Reschedule' })).toEqual({
      action: 'reschedule',
    });
  });
});

describe('automation & flow preset integrity', () => {
  it('treats "no", "false", "0", "off", and empty strings as falsy in {{#if}}', () => {
    const baseArgs = (pickupRequired: string) =>
      ({
        automation: {
          id: 'a1',
          account_id: 'acc-1',
          user_id: 'u1',
          name: 'test',
          trigger_type: 'visit_reminder_2h',
          trigger_config: {},
          is_active: true,
          execution_count: 0,
          created_at: '',
          updated_at: '',
        },
        contactId: 'c1',
        triggerEvent: 'visit_reminder_2h',
        parentStepId: null,
        branch: null,
        startPosition: 0,
        logId: null,
        context: {
          vars: {
            pickup_required: pickupRequired,
            pickup_location: 'Main Gate',
            pickup_time: '10:30 AM',
          },
        },
      }) as Parameters<typeof interpolate>[1];

    const tmpl =
      'Reminder. {{#if pickup_required}}Pickup from {{pickup_location}}. {{/if}}See you!';
    expect(interpolate(tmpl, baseArgs('no'))).toBe('Reminder. See you!');
    expect(interpolate(tmpl, baseArgs('false'))).toBe('Reminder. See you!');
    expect(interpolate(tmpl, baseArgs('0'))).toBe('Reminder. See you!');
    expect(interpolate(tmpl, baseArgs('off'))).toBe('Reminder. See you!');
    expect(interpolate(tmpl, baseArgs(''))).toBe('Reminder. See you!');
    expect(interpolate(tmpl, baseArgs('yes'))).toBe(
      'Reminder. Pickup from Main Gate. See you!'
    );
  });

  it('validates all automation starter templates cleanly', () => {
    for (const tpl of Object.values(AUTOMATION_TEMPLATES)) {
      const issues = validateStepsForActivation(
        tpl.steps
          .filter((s) => !s.parent_index && s.parent_index !== 0)
          .map((s) => ({
            step_type: s.step_type,
            step_config: s.step_config as Record<string, unknown>,
          }))
      );
      expect(issues, `template ${tpl.slug} issues`).toEqual([]);
    }
  });

  it('validates all flow starter templates cleanly', () => {
    for (const tpl of listFlowTemplates()) {
      const errors = validateFlowForActivation(
        {
          name: tpl.name,
          trigger_type: tpl.trigger_type,
          trigger_config: tpl.trigger_config as Record<string, unknown>,
          entry_node_id: tpl.entry_node_id,
        },
        tpl.nodes.map((n) => ({
          node_key: n.node_key,
          node_type: n.node_type,
          config: n.config as Record<string, unknown>,
        }))
      ).filter((i) => i.severity === 'error');
      expect(errors, `flow ${tpl.slug} errors`).toEqual([]);
    }
  });
});

describe('cost sheet defaults & migration 156 invariants', () => {
  it('defaults GST and parking to 0 for Plot listings and respects tenant defaults', () => {
    const plotCalc = calculateCostSheet({
      price: 5_000_000,
      propertyType: 'Plot',
      possessionStatus: 'under_construction',
    });
    expect(plotCalc.gstPercent).toBe(0);
    expect(plotCalc.parkingCost).toBe(0);

    const customCalc = calculateCostSheet({
      price: 10_000_000,
      propertyType: 'Apartment',
      possessionStatus: 'under_construction',
      defaults: {
        gst_percent: 1,
        stamp_duty_percent: 5,
        registration_fee: 50_000,
        parking_cost: 250_000,
      },
    });
    expect(customCalc.gstPercent).toBe(1);
    expect(customCalc.stampDutyPercent).toBe(5);
    expect(customCalc.registrationFee).toBe(50_000);
    expect(customCalc.parkingCost).toBe(250_000);
  });

  it('keeps migration 156 free of illegal [HI] template lookups and legacy emojis', () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        'supabase/migrations/156_preset_modernization.sql'
      ),
      'utf8'
    );
    expect(sql).toContain('seed_re_presets_for_account');
    expect(sql).toContain('auto_round_robin_on_ingest');
    expect(sql).toContain('fallback_template_name');
    expect(sql).not.toContain('[HI] ');
  });
});
