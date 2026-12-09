// Ping-pong contra a hibernação do plano gratuito do Render, que suspende o serviço após
// 15 minutos sem tráfego de entrada. O servidor chama o próprio /ping pela URL pública
// (a chamada passa pelo proxy do Render, como a de um usuário) e o /ping responde "pong".
// Um serviço já dormindo não roda este código: quem o acorda é o agendador externo
// descrito em PING_PONG.md.

const MINUTE = 60 * 1000;

/**
 * Pong recebido: próximo ping em `intervalMs`. Sem pong: tenta de novo em `retryMs`,
 * porque esperar outro intervalo inteiro passaria dos 15 minutos.
 * Devolve a função que encerra o ciclo. Sem URL pública (fora do Render) não faz nada.
 */
export function startPingPong({
  url = process.env.RENDER_EXTERNAL_URL,
  enabled = process.env.PING_PONG !== 'off',
  intervalMs = 10 * MINUTE,
  retryMs = MINUTE,
  timeoutMs = MINUTE / 2,
  fetchFn = fetch,
  logger = console,
} = {}) {
  if (!enabled || !url) return () => {};

  const target = new URL('/ping', url).href;
  let timer;
  let stopped = false;
  let responding = false;

  const schedule = (ms) => {
    timer = setTimeout(round, ms);
    // Não segura o processo aberto no encerramento.
    timer.unref();
  };

  async function round() {
    let failure = null;
    try {
      const response = await fetchFn(target, { signal: AbortSignal.timeout(timeoutMs) });
      const body = await response.text();
      if (!response.ok || !body.includes('pong')) failure = `status ${response.status} sem pong`;
    } catch (err) {
      failure = err.message;
    }
    if (stopped) return;

    // Registra só a primeira resposta e as mudanças, para não encher o log.
    if (failure) logger.warn(`[PING-PONG] falha em ${target}: ${failure}`);
    else if (!responding) logger.log(`[PING-PONG] pong recebido de ${target}`);
    responding = !failure;

    schedule(failure ? retryMs : intervalMs);
  }

  logger.log(`[PING-PONG] ativo: ${target} a cada ${intervalMs / MINUTE} min`);
  schedule(retryMs);

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
