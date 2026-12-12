// @vitest-environment node
import { describe, expect, it } from 'vitest';
import sitemap from './sitemap';

describe('sitemap', () => {
  it('lists only public pages of the banca host', async () => {
    const entries = await sitemap();

    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.url.startsWith('https://banca.monivia.it/')).toBe(true);
      expect(entry.url).not.toContain('/admin');
      expect(entry.url).not.toContain('/dashboard');
      expect(entry.url).not.toContain('/api');
      expect(entry.url).not.toContain('/invite/');
      expect(entry.url).not.toContain('/reset-password/');
    }
  });

  it('includes the public landing page', async () => {
    const entries = await sitemap();
    expect(entries.some((entry) => entry.url === 'https://banca.monivia.it/')).toBe(true);
  });
});
