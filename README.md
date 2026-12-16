# PistasL3

_Memoria técnica de reuniones._

Aplicación web interna para soporte de Nivel 3: ingesta de reuniones técnicas, extracción de conocimiento con IA, búsqueda híbrida (pgvector + keywords) y glosario/wiki editable.

## Stack

- **Runtime/PM:** Bun
- **Frontend:** React + Vite + Tailwind CSS + Lucide (`/client`)
- **Backend:** Node.js + Express + TypeScript (`/server`)
- **DB:** PostgreSQL + `pgvector` (conexión por `DATABASE_URL`)
- **IA modular:** Gemini u OpenAI/Groq-compatible (configurable por `.env`)

## Estructura

```text
.
├── client/        # Frontend React (Vite)
├── server/        # API Express + IA + RAG
├── schema.sql     # Esquema PostgreSQL + pgvector (idempotente)
├── .env.example   # Variables de entorno
└── README.md
```

## 1) Configurar entorno

Copiá `.env.example` a `.env` y completá los valores:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```
```bash
# macOS/Linux
cp .env.example .env
```

Variables clave:
- `DATABASE_URL` (**requerida**): conexión PostgreSQL existente
- `AI_PROVIDER`: `gemini` u `openai`
- `GEMINI_API_KEY` o `OPENAI_API_KEY` / `GROQ_API_KEY` (según proveedor)
- `PORT` (API, por defecto `3001`)

> No se requieren credenciales hardcodeadas. La app usa exclusivamente `DATABASE_URL`.

## 2) Aplicar esquema en la base (pgvector)

Con una base PostgreSQL accesible por `DATABASE_URL` (con extensión `pgvector` disponible):

```powershell
# Windows PowerShell
$env:DATABASE_URL="postgresql://usuario:password@host:5432/soportekb"
psql "$env:DATABASE_URL" -f schema.sql
```
```bash
# macOS/Linux
export DATABASE_URL="postgresql://usuario:password@host:5432/soportekb"
psql "$DATABASE_URL" -f schema.sql
```

`schema.sql` crea extensiones/tablas/índices de forma idempotente (`IF NOT EXISTS`).

## 3) Instalar dependencias (Bun)

```bash
cd server
bun install

cd ../client
bun install
```

## 4) Correr server y client (Bun)

**Terminal 1 (API):**
```bash
cd server
bun run dev
```

**Terminal 2 (Frontend):**
```bash
cd client
bun run dev
```

- API: `http://localhost:3001` (`/api/health`)
- Web: `http://localhost:5173` (proxy `/api` al backend)

## Funcionalidades

- **/upload**: subida de video/audio con módulos y etiquetas como chips dinámicos (sugerencias solo desde valores guardados), transcripción con timestamps, extracción de procedimientos y glosario, embeddings de 1536 dimensiones
- **/chat**: consulta en lenguaje natural con respuesta basada solo en contexto recuperado (Diagnóstico, Pasos, Datos/Queries/Payloads, Fuentes con reunión y minuto)
- **/glossary**: procedimientos/runbooks y glosario con búsqueda y filtros por módulo/etiqueta (incluidos los de la reunión) y edición manual
- **/meetings**: historial, estado de procesamiento, resumen y transcripción completa

## Notas

- `ffmpeg` es opcional pero recomendado para extraer audio de videos antes de transcribir.
- Si `pgvector` no está disponible, `schema.sql` usa `float4[]` con similitud coseno portable (sin cambiar endpoints ni rutas).
- Si la base no contiene evidencia para una consulta, el asistente lo indica explícitamente (sin inventar pasos).
