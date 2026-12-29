// Edge Function "ai" de Supabase: proxy a Claude solo para la cuenta en ALLOWED_USER_ID.
// Secretos (Supabase → Edge Functions → Secrets; NUNCA en el repositorio):
//   ANTHROPIC_API_KEY  tu clave de Anthropic
//   ALLOWED_USER_ID    tu User UID (Authentication → Users)
//   CLAUDE_MODEL       opcional (por defecto claude-opus-5-5)
// SUPABASE_URL y SUPABASE_ANON_KEY los pone Supabase automáticamente.
import Anthropic from "npm:@anthropic-ai/sdk@1.6.0";
import { createHandler } from "./handler.js";

const handle = createHandler({
  env: (name: string) => Deno.env.get(name),
  // tope por debajo del límite de tiempo de la función, para devolver un error claro en vez de un corte
  makeClient: (apiKey: string) => new Anthropic({ apiKey, timeout: 140_000, maxRetries: 1 }),
});

Deno.serve(handle);
