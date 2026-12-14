# Guía práctica de correo de contacto y difusión

Criterios ligeros de redacción clara, brevedad y entregabilidad para borradores y plantillas de correo en **Muntrume Motorsport**, sin añadir herramientas de pago, bases de datos externas, píxeles de rastreo ni complejidad adicional (`0` lecturas a Cloudflare D1 y sin modificar rutinas de correo existentes).

## 1. Reglas de oro (entregabilidad y lectura rápida)

- **Longitud objetivo:** **25–45 palabras** (máximo estricto **< 75 palabras**). Dos o tres líneas escaneables superan siempre a un bloque largo.
- **Asunto de 1–3 palabras:** directo, natural, **sin emojis**, sin exclamaciones ni reclamos comerciales (`URGENTE`, `OFERTA`, `GRATIS`, `RE:` falso).
  - Ejemplos válidos: `setups gt3`, `colaboración muntru.me`, `consulta 2027 s1`.
- **Texto plano sin píxel de apertura:** redactar en texto plano (sin maquetación HTML pesada ni imágenes embebidas) y **sin píxel de seguimiento de apertura**, para evitar filtros de spam y preservar privacidad.
- **Un único foco (0–1 enlace):** si incluyes URL en el primer contacto, usa una sola y en formato limpio (por ejemplo `https://muntru.me/bop/` o `https://muntru.me/calendar/`), sin acortadores.
- **Cierre suave de baja fricción:** evita pedir una reunión o llamada en el primer mensaje; cierra con una pregunta sencilla y opción clara de descarte (*"¿Te sirve?"*, *"Si no te encaja ahora, sin problema."*).

## 2. Plantillas transaccionales activas (`muntru.me`)

Las plantillas del panel de Race Control (`public/assets/js/admin.js`, `EMAIL_TEMPLATES` y `openCredentialsResultModal`) siguen las mismas reglas de entregabilidad (`0` D1, sin píxeles de apertura):
- `welcome` (`acceso muntru.me`), `reset` (`enlace acceso`), `code` (`codigo 482910`), `temp_password` (`clave temporal`) y `nec` (`briefing nec`).
- Seguimiento limitado a **un único recordatorio opcional** en contacto/difusión; sin envíos masivos ni dependencias de pago.

## 3. Qué se descarta explícitamente

- Plataformas o secuenciadores de pago, servicios externos de *warm-up*, CRM externos o compra/enriquecimiento de bases de datos.
- Píxeles de apertura, seguimiento de clics y envíos masivos automatizados.
- Modificar las rutinas de correo ya existentes en el repositorio.

## 3. Borradores base (`ES / EN`)

### A) Contacto directo con piloto o equipo (`ES`)
- **Asunto:** `setups 2027 s1`
- **Cuerpo (~36 palabras):**
  ```text
  Hola [Nombre],

  Estamos dejando al día la referencia semanal road (GT3, GTP, GT4 y TCR) y el archivo en muntru.me/bop/ sin registro ni ruido.

  ¿Te encajaría probarlo esta semana y decirnos si te cuadra el formato?
  ```

### B) Contacto directo / colaboración (`EN`)
- **Subject:** `muntru.me bop`
- **Body (~37 palabras):**
  ```text
  Hi [Name],

  We put together a clean weekly road BoP & schedule reference for 2027 Season 1 at https://muntru.me/bop/ — plain data, no bloat.

  Would it be useful for your team to take a quick look?
  ```

### C) Respuesta de seguimiento breve (`ES`)
- **Asunto:** `nota rápida`
- **Cuerpo (~27 palabras):**
  ```text
  Hola [Nombre],

  Solo por cerrar el hilo: dejamos la guía y los enlaces activos en muntru.me. Si ahora no te encaja, sin problema.
  ```
