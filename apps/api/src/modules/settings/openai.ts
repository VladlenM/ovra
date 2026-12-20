import { createOpenAI } from '@ai-sdk/openai';
import type { JudgeSettings } from './settings.service';

/**
 * The OpenAI model Ovra itself calls (the AI judge and "Prompt in Ovra" runs), from the key in Settings.
 * Chat Completions, so an OpenAI-compatible base URL works too.
 */
export function openaiModel(s: JudgeSettings, model = s.model) {
  if (!s.apiKey) throw Object.assign(new Error('Add an OpenAI key in Settings first.'), { waiting: true });
  return createOpenAI({ apiKey: s.apiKey, ...(s.baseUrl ? { baseURL: s.baseUrl } : {}) }).chat(model);
}
