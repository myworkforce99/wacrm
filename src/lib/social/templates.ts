/**
 * Real estate social media post templates.
 * Structured as fill-in-the-blank prompts that the AI caption
 * generator can use as starting points.
 */

export type SocialPostTemplateCategory =
  'property_launch' | 'site_visit' | 'testimonial' | 'offer' | 'general';

export interface SocialPostTemplate {
  id: string;
  title: string;
  category: SocialPostTemplateCategory;
  promptSeed: string; // Sent as `property_details` to the generate-caption API
  suggestedHashtags: string[];
}

export const SOCIAL_POST_TEMPLATES: SocialPostTemplate[] = [
  {
    id: 'new-launch',
    title: 'New Project Launch',
    category: 'property_launch',
    promptSeed:
      'New residential project launch. Highlight exclusivity and early-bird pricing.',
    suggestedHashtags: [
      '#NewLaunch',
      '#RealEstate',
      '#IndianRealty',
      '#DreamHome',
    ],
  },
  {
    id: 'site-visit-invite',
    title: 'Site Visit Invitation',
    category: 'site_visit',
    promptSeed:
      'Inviting leads to visit the site. Emphasize the experience and personal tour.',
    suggestedHashtags: ['#SiteVisit', '#PropertyTour', '#BookNow'],
  },
  {
    id: 'happy-client',
    title: 'Happy Client Story',
    category: 'testimonial',
    promptSeed:
      'Sharing a client success story. Warm, grateful, community-focused tone.',
    suggestedHashtags: ['#HappyClient', '#Testimonial', '#RealEstateIndia'],
  },
  {
    id: 'limited-offer',
    title: 'Limited-Time Offer',
    category: 'offer',
    promptSeed:
      'Special pricing or offer ending soon. Create urgency without being pushy.',
    suggestedHashtags: ['#LimitedOffer', '#EarlyBird', '#RealEstateDeals'],
  },
  {
    id: 'project-update',
    title: 'Project Construction Update',
    category: 'general',
    promptSeed:
      'Project construction milestone update. Build trust and excitement.',
    suggestedHashtags: ['#ConstructionUpdate', '#Progress', '#YourDreamHome'],
  },
  {
    id: 'open-house',
    title: 'Open House Weekend',
    category: 'site_visit',
    promptSeed:
      'Weekend open house event inviting families to tour sample flats with complimentary pickup and on-the-spot pricing.',
    suggestedHashtags: [
      '#OpenHouse',
      '#WeekendVisit',
      '#SampleFlat',
      '#RealEstateIndia',
    ],
  },
  {
    id: 'just-sold',
    title: 'Just Sold / Handover',
    category: 'testimonial',
    promptSeed:
      'Celebrating a recent unit booking or key handover. Emphasize trust, RERA transparency, and remaining inventory.',
    suggestedHashtags: ['#JustSold', '#KeyHandover', '#DreamHome', '#Verified'],
  },
  {
    id: 'price-drop',
    title: 'Price Drop / Last Units',
    category: 'offer',
    promptSeed:
      'Limited last units remaining or exclusive developer price revision. Clear CTA to request the updated cost sheet.',
    suggestedHashtags: ['#PriceDrop', '#LastUnits', '#CostSheet', '#ActFast'],
  },
  {
    id: 'festive-offer',
    title: 'Festive Offer (Diwali / Akshaya Tritiya)',
    category: 'offer',
    promptSeed:
      'Festive season home-buying offer with waived stamp duty, gold coin, or flexible payment plan.',
    suggestedHashtags: [
      '#FestiveOffer',
      '#DiwaliHomes',
      '#AuspiciousStart',
      '#IndianRealty',
    ],
  },
  {
    id: 'nri-investment',
    title: 'NRI / Investment Spotlight',
    category: 'property_launch',
    promptSeed:
      'High-yield investment property spotlight tailored for NRIs and investors. Highlight rental yield, appreciation corridor, and RERA registration.',
    suggestedHashtags: [
      '#NRIInvestment',
      '#RentalYield',
      '#PropertyInvestment',
      '#RERARegistered',
    ],
  },
];

export function getTemplatesByCategory(
  category?: SocialPostTemplateCategory | 'all'
): SocialPostTemplate[] {
  if (!category || category === 'all') return SOCIAL_POST_TEMPLATES;
  return SOCIAL_POST_TEMPLATES.filter((tpl) => tpl.category === category);
}

export function getTemplateById(id: string): SocialPostTemplate | undefined {
  return SOCIAL_POST_TEMPLATES.find((tpl) => tpl.id === id);
}
