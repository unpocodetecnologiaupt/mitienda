# MCP de envíos (fase 5)

Servidor `mensajeria-chida` 1.0.0 en `http://127.0.0.1:4500/mcp`, HTTP (streamable), sin credenciales, simulado.
**Estado: integrado con las opciones 1 a 4.** Con `ENVIOS_MCP_URL` vacío se usa el simulador en memoria.
El cliente está hecho con `httpx` en `app/proveedor_envios.py`: el SDK oficial no se pudo descargar.

## Datos para crear una guía (`crear_guia`)

| Campo del MCP | Obligatorio | En la app |
|---|---|---|
| `remitente.nombre` | Sí | `ENVIOS_REMITENTE_NOMBRE` |
| `remitente.ciudad` (con cobertura) | Sí | `ENVIOS_REMITENTE_CIUDAD` |
| `remitente.direccion` | No | `ENVIOS_REMITENTE_DIRECCION` |
| `remitente.telefono` | No | Falta |
| `destinatario.nombre` | Sí | Cliente del pedido |
| `destinatario.ciudad` (con cobertura) | Sí | Ciudad del pedido, hoy texto libre |
| `destinatario.direccion`, `.telefono` | No | Ya están |
| `paquete.peso_kg` (> 0) | Sí | Suma de `peso_gramos` |
| `paquete.contenido` | No | Lista de productos |
| `paquete.largo_cm`, `ancho_cm`, `alto_cm` | No | Faltan |
| `servicio`: `estandar`, `express`, `mismo_dia` (hasta 200 km) | No (`estandar`) | Ya está en la API |
| `referencia` | No | Número de envío |

Ciudades con cobertura: Tijuana, Hermosillo, Chihuahua, Monterrey, Culiacán, Guadalajara, León, Querétaro, Ciudad de México, Toluca, Puebla, Veracruz, Oaxaca, Villahermosa, Mérida, Cancún.

## Información que entrega

- `cotizar_envio` (no crea nada): distancia, ruta, peso cobrable y, por servicio, precio en MXN, días y fecha estimada.
- `crear_guia`: número de guía, precio y URL de la etiqueta.
- `rastrear_envio`: estado, ubicación e historial de eventos.
- `obtener_etiqueta`: URL de la etiqueta imprimible.

`crear_guia`, `rastrear_envio` y `listar_envios` devuelven además `referencia`, `ciudad_actual`, `precio`, `entrega_estimada` y `eventos` (el más reciente primero; `listar_envios` no los incluye).

## Opciones

Elegidas: **1 a 4**. Las demás quedan disponibles.

| # | Opción | Campos | Recomendada |
|---|---|---|---|
| 1 | Ciudad como lista de cobertura (pedido y remitente) | `ciudad` | Sí, necesaria |
| 2 | Cotizar antes de crear el envío y guardar el costo | costo, fecha estimada | Sí |
| 3 | Ver historial y ubicación | eventos, ubicación | Sí |
| 4 | Ver o imprimir la etiqueta | URL | Sí |
| 5 | Medidas del paquete | largo, ancho, alto por envío | No |
| 6 | Teléfono del remitente | `ENVIOS_REMITENTE_TELEFONO` | No |
| 7 | Programar recolección (`programar_recoleccion`) | fecha, horario | No |
| 8 | Motivo al cancelar o devolver | motivo | No |
| 9 | Reportar y resolver incidencias | motivo, nota | No |
| 10 | Botón «Simular avance» (`avanzar_envio`) | ninguno | Sí, para probar |

No hay que quitar ningún campo actual.

## Operaciones y estados

| Operación del proveedor | Herramienta |
|---|---|
| generar guía | `crear_guia` |
| comprobar si ya existe tras un timeout | `listar_envios` con `buscar` = referencia |
| consultar estado | `rastrear_envio` |
| cancelar (antes de salir) | `cancelar_envio` |
| pedir devolución | `iniciar_devolucion` |

| Estado del MCP | Estado en la app |
|---|---|
| `creada` | `preparando` |
| `recolectada`, `en_transito`, `en_centro_local`, `en_ruta` | `en_transito` |
| `entregada` | `entregado` |
| `incidencia` | `con_problema` |
| `en_devolucion` | `devolucion_en_transito` |
| `devuelta` | `devolucion_en_transito` con llegada informada |
| `cancelada` | `cancelado` |

## Cuidado con la referencia

El número de envío solo no basta: el MCP conserva sus guías aunque se reinicie la base de la app, y `buscar` es una búsqueda de texto («1» coincide con muchas). La referencia debe ser única (`MT-<envío>-<fecha de creación>`) y compararse exacta.
