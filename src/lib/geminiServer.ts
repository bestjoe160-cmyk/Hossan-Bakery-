import { GoogleGenAI } from '@google/genai';

let cachedGeminiClient: GoogleGenAI | null | undefined;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env['GEMINI_API_KEY'] || '').trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}
