import type { MetadataRoute } from 'next';

const BASE_URL = 'https://banca.monivia.it';

/**
 * Sitemap of the public banking site.
 *
 * Only the landing page is public content: /login and /forgot-password are
 * utility pages, and every /admin, /dashboard, /api, /invite and
 * /reset-password route is private (several of them carry one-time tokens).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${BASE_URL}/`,
      changeFrequency: 'weekly',
      priority: 1,
    },
  ];
}
