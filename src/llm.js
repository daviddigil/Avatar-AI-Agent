// One OpenAI-compatible tool-calling client for all three "brain" options:
//   openai     -> api.openai.com
//   google     -> Gemini OpenAI-compatible endpoint
//   selfhosted -> Ollama / vLLM / LM Studio / llama.cpp server (any /v1/chat/completions)
export function llmConfig(provider, env = process.env) {
  switch (provider) {
    case 'openai': return env.OPENAI_API_KEY && { baseUrl: 'https://api.openai.com/v1', key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || 'gpt-6-luna' };
    case 'google': return env.GEMINI_API_KEY && { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || 'gemini-2.5-flash' };
    case 'selfhosted': return env.SELF_HOSTED_LLM_URL && { baseUrl: env.SELF_HOSTED_LLM_URL.replace(/\/$/, ''), key: env.SELF_HOSTED_LLM_KEY || 'none', model: env.SELF_HOSTED_MODEL || 'llama3.1' };
    case 'heygen': // HeyGen renders the avatar; the brain is the first configured LLM.
      return llmConfig('openai', env) || llmConfig('google', env) || llmConfig('selfhosted', env);
    default: return null;
  }
}

export async function chatCompletion(cfg, messages, tools) {
  const modelOptions = cfg.baseUrl === 'https://api.openai.com/v1' && cfg.model.startsWith('gpt-6') ? { reasoning_effort: 'none' } : { temperature: 0.3 };
  const r = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.model, messages, tools, tool_choice: 'auto', ...modelOptions }),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (await r.json()).choices[0].message;
}
