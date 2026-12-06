import { describe, expect, it } from 'vitest';
import {
  parseContactsDeepLinkParams,
  parseInboxContactParam,
  parsePropertiesSearchParam,
  resolveTagIdFromParam,
} from './deep-links';

describe('deep-links helpers', () => {
  it('parseInboxContactParam supports both ?contactId= and legacy ?contact=', () => {
    expect(parseInboxContactParam(new URLSearchParams('contactId=c-123'))).toBe(
      'c-123'
    );
    expect(parseInboxContactParam(new URLSearchParams('contact=c-456'))).toBe(
      'c-456'
    );
    expect(
      parseInboxContactParam(
        new URLSearchParams('contactId=c-123&contact=c-456')
      )
    ).toBe('c-123');
    expect(parseInboxContactParam(new URLSearchParams(''))).toBeNull();
  });

  it('parseContactsDeepLinkParams parses q, tag, contactId, assigned_to, and unassigned=true', () => {
    expect(
      parseContactsDeepLinkParams(
        new URLSearchParams('q=Rahul&tag=hot-lead&contactId=c-9')
      )
    ).toEqual({
      search: 'Rahul',
      tag: 'hot-lead',
      contactId: 'c-9',
      assignee: null,
    });

    expect(
      parseContactsDeepLinkParams(new URLSearchParams('unassigned=true'))
    ).toEqual({
      search: null,
      tag: null,
      contactId: null,
      assignee: 'unassigned',
    });

    expect(
      parseContactsDeepLinkParams(new URLSearchParams('assigned_to=user-42'))
    ).toEqual({
      search: null,
      tag: null,
      contactId: null,
      assignee: 'user-42',
    });
  });

  it('resolveTagIdFromParam matches by tag ID or slugified tag name', () => {
    const tags = [
      { id: 'tag-1', name: 'Hot Lead' },
      { id: 'tag-2', name: 'Site Visit Scheduled' },
    ];
    expect(resolveTagIdFromParam('tag-2', tags)).toBe('tag-2');
    expect(resolveTagIdFromParam('hot-lead', tags)).toBe('tag-1');
    expect(resolveTagIdFromParam('Hot Lead', tags)).toBe('tag-1');
    expect(resolveTagIdFromParam('unknown', tags)).toBeNull();
  });

  it('parsePropertiesSearchParam extracts trimmed ?search=', () => {
    expect(
      parsePropertiesSearchParam(
        new URLSearchParams('search=Whitefield%203BHK')
      )
    ).toBe('Whitefield 3BHK');
    expect(
      parsePropertiesSearchParam(new URLSearchParams('search=   '))
    ).toBeNull();
  });
});
