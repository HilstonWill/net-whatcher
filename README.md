# Oyente de latidos

Servidor propio (Python estándar, sin dependencias) que recibe los latidos de la app NetWatch
y te avisa por ntfy/Telegram cuando dejan de llegar y cuando vuelven.

- `GET /beat/<TOKEN>/<lugar>` → latido (lo llama la app cada 60 s)
- `GET /status/<TOKEN>` → panel con el estado de cada lugar
- `GET /test/<TOKEN>` → envía un aviso de prueba
- `GET /health` → para el health check de Render

Variables: ver la cabecera de `server.py` (TOKEN, GRACE_S, NTFY_TOPIC, TG_TOKEN, TG_CHAT, TZ_OFFSET_H).

## Local
    $env:TOKEN="un-secreto-largo-1234"; $env:NTFY_TOPIC="mi-tema"; python server.py

## Render
Runtime Python · Build: `echo ok` · Start: `python server.py` · Health check: `/health`.
Plan *free* se duerme tras 15 min sin tráfico (los latidos cada minuto lo mantienen despierto);
plan *starter* nunca duerme.
