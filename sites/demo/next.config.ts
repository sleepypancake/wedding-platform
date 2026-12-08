import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Next.js не должен сам писать указания для AI-агентов в AGENTS.md:
  // правила проекта ведутся шаблоном, а версии зафиксированы ADR-01.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
