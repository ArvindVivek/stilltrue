// What every test gets for `@forge/llm` (vitest.config.ts aliases it here). The real module throws
// "Forge runtime not found" at import, and the kit barrel imports it, so anything that loads
// src/kitAdapter.ts would crash without this. Calls go to the kit's fakeLlm (./llm).
import { llmModule } from './llm';

const m = llmModule();

export const chat = m.chat;
export const list = m.list;
export const stream = m.stream;
