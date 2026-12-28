# Arquitectura modular Pro de Muntrume Motorsport (4,99 $/mes, coste marginal ~0)

## Principio de diseño
Cálculo pesado en cliente/Rust (`.ibt` y `.sto` locales), cero llamadas LLM obligatorias por usuario, y snapshots compartibles de solo lectura para proteger el margen de 4,99 $/mes y evitar escrituras continuas a D1.

## 1. Módulos Pro sobre la base existente
1. **Estrategia de endurance en vivo (local + snapshot):**
   - Reutiliza `desktop/core/src/strategy.rs` en el cliente para combustible/vuelta, margen de seguridad, número de *stints*, ventanas de *pit stop*, degradación estimada y rotación de pilotos.
   - Vista compartible de solo lectura mediante enlace/snapshot JSON estático o en caché edge (0 escrituras en D1 por refresco de pista).
2. **Diagnóstico de setups por síntoma (`.ibt` → `.sto`):**
   - Motor determinista por reglas que cruza métricas locales del `.ibt` con síntomas declarados (subviraje entrada/media/salida, sobreviraje en tracción, bloqueo, sobrecalentamiento de neumáticos tras N vueltas) y sugiere **un ajuste mínimo conservador** sobre el `.sto` con dirección, magnitud, trade-off y aviso de validación en pista.
3. **Análisis de *racecraft*, tráfico y tarjeta post-carrera:**
   - Separa ritmo en aire limpio frente a tráfico/banderas azules, pérdida estimada, *incident points* por sector y **un único objetivo accionable**.
   - Exportación de tarjeta corta lista para Discord.
4. ***Compliance* y empaquetado de *liveries* (`skins.muntru.me`):**
   - Validador previo a exportación de dorsales, coherencia de marca, nombres de archivo y formato `.tga`/kits para ligas y eventos oficiales.

## 2. Matriz comercial Free vs. Pro vs. Equipo

| Función | Free (adquisición) | Pro (4,99 $/mes) | Equipo (futuro) |
| :--- | :--- | :--- | :--- |
| Modo local sin D1, setups `.sto` base y overlays | Incluido | Incluido | Incluido |
| Estrategia de endurance | Calculadora básica local | Snapshots compartibles + rotación | Sala compartida en vivo |
| Diagnóstico `.ibt` → `.sto` | Lectura básica | Reglas por síntoma + comparativa antes/después | Historial compartido |
| *Racecraft* post-carrera | Resumen básico | Aire limpio vs tráfico + tarjeta Discord | Comparativa entre pilotos |
| *Liveries* (`skins.muntru.me`) | Visor/editor web | Validador de *compliance* y empaquetado | Gestión de kits de equipo |

## 3. Coste marginal estimado por usuario activo Pro
- Cálculo `.ibt`/`.sto`/estrategia: **~0 $** (100% local en cliente/navegador).
- Edge/D1/snapshots: **< 0,05 $/mes** por usuario con caché corta y sin escrituras por vuelta.

## 4. Próximos hitos de validación con pilotos
1. Validar motor de estrategia y snapshot en una tanda de resistencia de 2 h.
2. Contrastar 5 diagnósticos por síntoma con datos reales de `.ibt` antes de abrir el paywall.
3. Probar el validador `.tga` con 3 pinturas de liga oficial en `skins.muntru.me`.
