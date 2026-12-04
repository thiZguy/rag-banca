# Antigravity CLI para generar el lote de la demo

`npm run responder` puede redactar con Antigravity CLI (`agy`) y la suscripción de quien lo corre, con `-- --agy <modelo>`. La API gratuita sigue siendo la opción por defecto (ADR 0005). Se agregó porque el 3 de diciembre de 2026 la cuota diaria de `gemini-3.6-flash` (20 solicitudes) se agotó a mitad del lote y `gemini-3.8-flash` respondía 503 por saturación.

Consecuencias aceptadas:

- **Solo sirve en local.** Necesita una sesión personal iniciada. La demo pública tiene que usar la API.
- **`agy` es un agente, no un modelo a secas.** Trae navegador y terminal, y suma sus propias instrucciones al prompt. Corre con `--sandbox`, en una carpeta vacía y sin las claves del `.env`. Si usa cualquier herramienta, la respuesta se descarta.
- **El lote puede mezclar modelos.** Cada respuesta guarda el suyo en `modelo`.
