import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Verhindert, dass Next ein public/nexus/index.html als /nexus ausliefert
  // und relative CSS-Pfade zu /css/... kaputt auflöst.
  async redirects() {
    return [
      {
        source: '/',
        destination: '/nexus',
        permanent: false,
      },
      {
        source: '/nexus/',
        destination: '/nexus',
        permanent: false,
      },
      // Alte .html-URLs sauber umleiten
      {
        source: '/nexus/nexus.html',
        destination: '/nexus',
        permanent: false,
      },
      {
        source: '/nexus/index.html',
        destination: '/nexus/category',
        permanent: false,
      },
      {
        source: '/nexus/index',
        destination: '/nexus/category',
        permanent: false,
      },
      /* Debattenraum → der immersive Tunnel-Raum.
         Als Redirect (nicht Rewrite), damit die URL mitwandert: der Raum liegt
         unter /nexus/tunnel/ und lädt Geschwisterseiten (join.html) relativ.
         Query-Parameter — topic, from, name, av — reicht Next automatisch
         weiter. Der alte Raum bleibt unter /nexus/debate-room-legacy. */
      {
        source: '/nexus/debate-room',
        destination: '/nexus/tunnel/grid.html',
        permanent: false,
      },
      {
        source: '/nexus/debate-room.html',
        destination: '/nexus/tunnel/grid.html',
        permanent: false,
      },

      /* Legacy topic page → glass category (Unterthemen) */
      {
        source: '/nexus/topic',
        destination: '/nexus/category',
        permanent: false,
      },
      {
        source: '/nexus/topic.html',
        destination: '/nexus/category',
        permanent: false,
      },
      {
        source: '/nexus/:page.html',
        destination: '/nexus/:page',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/nexus',
        destination: '/nexus/nexus.html',
      },
      {
        source: '/nexus/story',
        destination: '/nexus/story.html',
      },
      {
        source: '/nexus/story-entry',
        destination: '/nexus/story-entry.html',
      },
      {
        source: '/nexus/category',
        destination: '/nexus/category.html',
      },
      {
        source: '/nexus/debate-room-legacy',
        destination: '/nexus/debate-room-legacy.html',
      },
    ];
  },
};

export default nextConfig;
