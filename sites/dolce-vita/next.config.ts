import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Образ для хостинга (sites/dolce-vita/Dockerfile) запускает сервер без pnpm и монорепо
  output: 'standalone',
  // Next.js не должен сам писать указания для AI-агентов в AGENTS.md:
  // правила проекта ведутся шаблоном, а версии зафиксированы ADR-01.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
