import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'JJ Nexus — Luxury Hotel Technology Platform',
    short_name: 'JJ Nexus',
    description: 'Enterprise luxury hotel technology platform designed to streamline guest engagement, bookings, operations, and hospitality management.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#f97316',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
