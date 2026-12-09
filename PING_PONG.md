# Ping-pong contra a hibernação do Render

No plano gratuito, o Render suspende o serviço após **15 minutos sem tráfego de entrada**.
A próxima visita espera cerca de 1 minuto enquanto ele religa.

O `GET /ping` (e o `GET /api/ping`) responde `pong` sem consultar o banco. Quem chama o `/ping`:

| Quem | Como | Para quê |
|---|---|---|
| O próprio servidor (`server/services/pingPong.js`) | a cada 10 min; sem resposta, tenta de novo em 1 min | manter acordado |
| cron-job.org (externo) | a cada 10 min | acordar se o serviço dormir mesmo assim |

O `/ping` não toca no banco de propósito: o Neon também suspende quando fica parado, e
mantê-lo acordado o tempo todo gastaria a cota gratuita dele.

## Servidor

Não precisa configurar nada: o Render preenche `RENDER_EXTERNAL_URL` sozinho. Após o deploy,
cerca de 1 minuto depois de subir, o log do serviço mostra `[PING-PONG] pong recebido`.
Fora do Render (no seu computador) o ciclo não liga.
Para desligar, crie a variável `PING_PONG=off` no painel do Render.

## cron-job.org

1. Crie a conta em <https://cron-job.org>.
2. **Create cronjob**:
   - URL: `https://SEU-SERVICO.onrender.com/ping` (copie o endereço do painel do Render)
   - Execution schedule: **Every 10 minutes**
   - Request method: **GET**
3. Ligue o aviso por e-mail de falha e de desativação do job.

O cron-job.org desiste da chamada após 30 segundos. Como religar o serviço leva cerca de
1 minuto, a chamada que o acorda pode aparecer como falha; a seguinte deve passar.
Após mais de 25 falhas seguidas o job é desativado.

## Cota de horas

O Render dá **750 horas gratuitas por mês para o workspace inteiro**. Um serviço ligado o mês
todo gasta até 744 horas. Um segundo serviço gratuito no mesmo workspace estoura a cota, e o
Render suspende **todos** os serviços gratuitos até o mês seguinte.

Se o jogo só precisa ficar no ar perto do evento, crie `PING_PONG=off` e deixe o cron-job.org
só no período do evento (ou pause o job depois).

Referências: [Render, plano gratuito](https://render.com/docs/free) e
[cron-job.org, FAQ](https://cron-job.org/en/faq/).
