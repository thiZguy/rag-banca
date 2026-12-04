# Asistente normativo bancario

Responde preguntas sobre normativa financiera chilena y muestra de dónde sacó cada respuesta: documento, artículo y página. Si los documentos cargados no respaldan una respuesta, lo dice.

Es una demostración. No reemplaza la asesoría legal.

## Cómo funciona

1. **Ingesta.** Cada PDF se separa por artículos. Cada artículo se guarda con su número, sus páginas y un embedding (una lista de números que representa su significado).
2. **Búsqueda.** La pregunta también se convierte en un embedding, y Postgres devuelve los 5 artículos más parecidos.
3. **Respuesta.** Gemini recibe solo esos 5 artículos y tiene que citar cada afirmación con `[n]`.
4. **Control.** El código revisa las citas. Si falta la cita, o apunta a un artículo que no se entregó, el asistente se abstiene.

El control comprueba que la cita exista. Que el artículo diga lo que la respuesta afirma se revisa a mano.

## Qué cubre

El asistente consulta 4 documentos, descargados el 28 de octubre de 2026:

- Ley 20.009, sobre fraude con tarjetas y transacciones electrónicas
- Ley 19.496, sobre derechos de los consumidores
- Ley 21.521, Ley Fintec
- Decreto 41, reglamento del Sello SERNAC

## Correrlo

Necesitas Node 24, Docker, y claves de [Voyage AI](https://dashboard.voyageai.com/) y [Gemini](https://aistudio.google.com/apikey).

```bash
npm ci
cp .env.example .env    # completa VOYAGE_API_KEY y GEMINI_API_KEY
npm run db:up
npm run db:migrate
npm run ingest          # lento a propósito: respeta el límite gratuito de Voyage (ADR 0006)
```

| Comando | Qué hace |
| --- | --- |
| `npm run ask -- "pregunta"` | Muestra los 5 artículos más cercanos |
| `npm run responder` | Responde `demo/preguntas.json` y guarda `demo/respuestas.json`. Si se corta, sigue donde quedó; con `-- --todo` las responde todas de nuevo |
| `npm run responder -- --agy gemini-4-neon-medium` | Lo mismo, con [Antigravity CLI](https://antigravity.google/docs/cli/headless/) y tu suscripción en vez de la API. Requiere `agy` en el PATH y sesión iniciada |
| `npm run eval:retrieval` | Mide si el artículo esperado aparece entre los 5 primeros |
| `npm test` | Tests, con Postgres real y sin llamar a Voyage ni a Gemini |

## Qué falta

- La aplicación web y la API.
- Las normas de la CMF y el dictamen del SERNAC: los PDF están en `corpus/raw`, pero todavía no se separan por secciones.
- La Ley 21.521 modifica otras leyes. Entre las páginas 21 y 32, algunos artículos de esas otras leyes aparecen como si fueran de la 21.521.
- La pregunta q01 de los evals espera un capítulo de la CMF que aún no se carga, así que no puede acertar.

Las decisiones técnicas están en [`docs/adr`](docs/adr).
