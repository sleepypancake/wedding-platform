// Всё в ./generated создаётся командой `pnpm api:generate` — вручную не править.
export { createClient, createConfig, type Client } from './generated/client/index.js';
export * from './generated/sdk.gen.js';
export type * from './generated/types.gen.js';
