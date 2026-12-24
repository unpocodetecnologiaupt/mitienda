"""Único módulo que abre conexiones y ejecuta SQL."""

import json
import sqlite3
import unicodedata
from collections.abc import Iterator
from contextlib import closing, contextmanager
from pathlib import Path
from typing import Any

# Los estados y las reglas de stock están en docs/PLAN.md.
ESQUEMA: str = """
CREATE TABLE IF NOT EXISTS productos (
    peso_gramos INTEGER NOT NULL DEFAULT 0 CHECK (peso_gramos >= 0),
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    sku TEXT NOT NULL COLLATE NOCASE UNIQUE,
    precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
    stock INTEGER NOT NULL CHECK (stock >= 0),
    stock_minimo INTEGER NOT NULL CHECK (stock_minimo >= 0),
    activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS pedidos (
    ciudad TEXT NOT NULL DEFAULT '',
    id INTEGER PRIMARY KEY,
    cliente TEXT NOT NULL,
    telefono TEXT NOT NULL,
    direccion TEXT NOT NULL,
    creado_en TEXT NOT NULL,
    cancelado_en TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS pedido_lineas (
    id INTEGER PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos (id),
    producto_id INTEGER NOT NULL REFERENCES productos (id),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
    UNIQUE (pedido_id, producto_id)
) STRICT;

CREATE TABLE IF NOT EXISTS envios (
    servicio TEXT NOT NULL DEFAULT 'estandar',
    pendiente TEXT,
    aviso TEXT,
    costo_centavos INTEGER,
    entrega_estimada TEXT,
    id INTEGER PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos (id),
    estado TEXT NOT NULL CHECK (estado IN (
        'solicitado', 'preparando', 'en_transito', 'con_problema',
        'devolucion_en_transito', 'entregado', 'cancelado', 'devuelto'
    )),
    guia TEXT,
    transportista TEXT,
    ultimo_estado_mcp TEXT,
    sincronizado_en TEXT,
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS envio_lineas (
    envio_id INTEGER NOT NULL REFERENCES envios (id),
    pedido_linea_id INTEGER NOT NULL REFERENCES pedido_lineas (id),
    cantidad INTEGER NOT NULL CHECK (cantidad > 0),
    PRIMARY KEY (envio_id, pedido_linea_id)
) STRICT;

CREATE TABLE IF NOT EXISTS proveedores (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS proveedor_productos (
    proveedor_id INTEGER NOT NULL REFERENCES proveedores (id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos (id),
    PRIMARY KEY (proveedor_id, producto_id)
) STRICT;

CREATE TABLE IF NOT EXISTS sucursales (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT NOT NULL,
    encargado TEXT NOT NULL,
    horario TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sucursal_productos (
    sucursal_id INTEGER NOT NULL REFERENCES sucursales (id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos (id),
    PRIMARY KEY (sucursal_id, producto_id)
) STRICT;

-- Personal de la tienda. El Asistente la busca con buscar_personal, sin edad.
-- edad: de 14 a 100 años. antiguedad: años en el puesto, de 0 a 80.
CREATE TABLE IF NOT EXISTS personal (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    edad INTEGER NOT NULL CHECK (edad BETWEEN 14 AND 100),
    puesto TEXT NOT NULL,
    antiguedad INTEGER NOT NULL CHECK (antiguedad BETWEEN 0 AND 80)
) STRICT;

-- Se recrea en cada arranque para que un cambio llegue a las bases existentes.
DROP VIEW IF EXISTS pedidos_con_estado;
CREATE VIEW pedidos_con_estado AS
WITH totales AS (
    SELECT pedido_id,
           sum(cantidad) AS unidades,
           sum(cantidad * precio_centavos) AS total_centavos
    FROM pedido_lineas
    GROUP BY pedido_id
),
despachos AS (
    SELECT e.pedido_id,
           -- Una devolución en camino sigue fuera del almacén: cuenta como despachada.
           sum(iif(e.estado IN ('en_transito', 'con_problema',
                                'devolucion_en_transito', 'entregado'),
                   el.cantidad, 0)) AS despachadas,
           sum(iif(e.estado = 'entregado', el.cantidad, 0)) AS entregadas,
           max(e.estado NOT IN ('entregado', 'cancelado', 'devuelto')) AS sin_resolver
    FROM envios e
    JOIN envio_lineas el ON el.envio_id = e.id
    GROUP BY e.pedido_id
)
SELECT p.*,
       t.total_centavos,
       CASE
           WHEN p.cancelado_en IS NOT NULL THEN
               CASE
                   WHEN d.sin_resolver THEN 'cancelacion_en_proceso'
                   WHEN d.entregadas > 0 THEN 'cerrado_parcial'
                   ELSE 'cancelado'
               END
           WHEN coalesce(d.despachadas, 0) = 0 THEN 'pendiente'
           WHEN d.despachadas < t.unidades THEN 'parcialmente_enviado'
           WHEN d.entregadas < t.unidades THEN 'enviado'
           ELSE 'entregado'
       END AS estado
FROM pedidos p
JOIN totales t ON t.pedido_id = p.id
LEFT JOIN despachos d ON d.pedido_id = p.id;
"""


class SkuDuplicado(Exception):
    pass


class StockInsuficiente(Exception):
    pass


class ProductoInexistente(Exception):
    pass


class ProductoInactivo(Exception):
    pass


class PedidoYaCancelado(Exception):
    pass


class PedidoInexistente(Exception):
    pass


class PedidoConEnvios(Exception):
    pass


class UnidadesNoPendientes(Exception):
    pass


class PesoFaltante(Exception):
    pass


class EstadoEnvioInvalido(Exception):
    pass


class BaseConDatos(Exception):
    pass


def _normalizar(texto: str) -> str:
    """Quita tildes y mayúsculas para que «cafe» encuentre «Café»."""
    descompuesto: str = unicodedata.normalize("NFKD", texto)
    return "".join(c for c in descompuesto if not unicodedata.combining(c)).casefold()


def conectar(ruta: Path) -> sqlite3.Connection:
    # FastAPI puede abrir, usar y cerrar la conexión en hilos distintos,
    # pero nunca a la vez: cada petición tiene la suya.
    conexion: sqlite3.Connection = sqlite3.connect(
        ruta, isolation_level=None, check_same_thread=False
    )
    conexion.row_factory = sqlite3.Row
    conexion.execute("PRAGMA foreign_keys = ON")
    conexion.create_function("normalizar", 1, _normalizar, deterministic=True)
    return conexion


def conectar_lectura(ruta: Path) -> sqlite3.Connection:
    """Conexión que SQLite no deja escribir: la única que usa el asistente."""
    conexion: sqlite3.Connection = sqlite3.connect(
        ruta.resolve().as_uri() + "?mode=ro", uri=True, isolation_level=None
    )
    conexion.row_factory = sqlite3.Row
    conexion.create_function("normalizar", 1, _normalizar, deterministic=True)
    return conexion


@contextmanager
def transaccion(conexion: sqlite3.Connection) -> Iterator[None]:
    conexion.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        conexion.rollback()
        raise
    conexion.commit()


# shortcut: sin migraciones; solo se agregan las columnas que les faltan a las bases viejas.
COLUMNAS_NUEVAS: tuple[tuple[str, str, str], ...] = (
    ("productos", "peso_gramos", "INTEGER NOT NULL DEFAULT 0 CHECK (peso_gramos >= 0)"),
    ("pedidos", "ciudad", "TEXT NOT NULL DEFAULT ''"),
    ("envios", "servicio", "TEXT NOT NULL DEFAULT 'estandar'"),
    ("envios", "pendiente", "TEXT"),
    ("envios", "aviso", "TEXT"),
    ("envios", "costo_centavos", "INTEGER"),
    ("envios", "entrega_estimada", "TEXT"),
)


def _agregar_columnas(conexion: sqlite3.Connection) -> None:
    for tabla, columna, tipo in COLUMNAS_NUEVAS:
        existe: bool = conexion.execute(
            "SELECT EXISTS (SELECT 1 FROM pragma_table_info(?) WHERE name = ?)",
            (tabla, columna),
        ).fetchone()[0]
        if not existe:
            # Nombres constantes de COLUMNAS_NUEVAS: ALTER TABLE no admite parámetros.
            conexion.execute(
                "ALTER TABLE " + tabla + " ADD COLUMN " + columna + " " + tipo
            )


def crear_esquema(ruta: Path) -> None:
    with closing(conectar(ruta)) as conexion:
        conexion.executescript(ESQUEMA)
        _agregar_columnas(conexion)


def listar_productos(
    conexion: sqlite3.Connection, busqueda: str = "", stock_bajo: bool = False
) -> list[sqlite3.Row]:
    return conexion.execute(
        """
        SELECT * FROM productos
        WHERE (instr(normalizar(nombre), normalizar(:busqueda)) > 0
               OR instr(normalizar(sku), normalizar(:busqueda)) > 0)
          AND (NOT :stock_bajo OR (activo AND stock <= stock_minimo))
        ORDER BY normalizar(nombre), id
        """,
        {"busqueda": busqueda, "stock_bajo": stock_bajo},
    ).fetchall()


def obtener_producto(
    conexion: sqlite3.Connection, producto_id: int
) -> sqlite3.Row | None:
    return conexion.execute(
        "SELECT * FROM productos WHERE id = ?", (producto_id,)
    ).fetchone()


def crear_producto(conexion: sqlite3.Connection, datos: dict[str, Any]) -> sqlite3.Row:
    try:
        return conexion.execute(
            """
            INSERT INTO productos
                (nombre, sku, precio_centavos, stock, stock_minimo, peso_gramos)
            VALUES (:nombre, :sku, :precio_centavos, :stock, :stock_minimo,
                    :peso_gramos)
            RETURNING *
            """,
            datos,
        ).fetchone()
    except sqlite3.IntegrityError as error:
        if error.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_UNIQUE:
            raise SkuDuplicado from error
        raise


def actualizar_producto(
    conexion: sqlite3.Connection, producto_id: int, cambios: dict[str, Any]
) -> sqlite3.Row | None:
    """Los campos en None conservan su valor. Devuelve None si no existe."""
    try:
        return conexion.execute(
            """
            UPDATE productos SET
                nombre = coalesce(:nombre, nombre),
                sku = coalesce(:sku, sku),
                precio_centavos = coalesce(:precio_centavos, precio_centavos),
                stock_minimo = coalesce(:stock_minimo, stock_minimo),
                activo = coalesce(:activo, activo),
                peso_gramos = coalesce(:peso_gramos, peso_gramos)
            WHERE id = :id
            RETURNING *
            """,
            {**cambios, "id": producto_id},
        ).fetchone()
    except sqlite3.IntegrityError as error:
        if error.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_UNIQUE:
            raise SkuDuplicado from error
        raise


def ajustar_stock(
    conexion: sqlite3.Connection, producto_id: int, cantidad: int
) -> sqlite3.Row | None:
    """Suma o resta en una sola sentencia. Devuelve None si no existe."""
    with transaccion(conexion):
        producto: sqlite3.Row | None = conexion.execute(
            """
            UPDATE productos SET stock = stock + :cantidad
            WHERE id = :id AND stock + :cantidad >= 0
            RETURNING *
            """,
            {"id": producto_id, "cantidad": cantidad},
        ).fetchone()
        if producto is None and obtener_producto(conexion, producto_id) is not None:
            raise StockInsuficiente
        return producto


def listar_pedidos(
    conexion: sqlite3.Connection, estado: str | None = None
) -> list[sqlite3.Row]:
    return conexion.execute(
        """
        SELECT * FROM pedidos_con_estado
        WHERE :estado IS NULL OR estado = :estado
        ORDER BY creado_en DESC, id DESC
        """,
        {"estado": estado},
    ).fetchall()


def obtener_pedido(conexion: sqlite3.Connection, pedido_id: int) -> sqlite3.Row | None:
    return conexion.execute(
        "SELECT * FROM pedidos_con_estado WHERE id = ?", (pedido_id,)
    ).fetchone()


def listar_lineas_pedido(
    conexion: sqlite3.Connection, pedido_id: int
) -> list[sqlite3.Row]:
    return conexion.execute(
        """
        SELECT l.id, l.producto_id, p.nombre, p.sku, l.cantidad, l.precio_centavos
        FROM pedido_lineas l
        JOIN productos p ON p.id = l.producto_id
        WHERE l.pedido_id = ?
        ORDER BY l.id
        """,
        (pedido_id,),
    ).fetchall()


def crear_pedido(
    conexion: sqlite3.Connection,
    *,
    cliente: str,
    telefono: str,
    direccion: str,
    ciudad: str,
    lineas: list[dict[str, int]],
) -> sqlite3.Row | None:
    """Crea el pedido y descuenta el stock de todas sus líneas, o no hace nada."""
    with transaccion(conexion):
        pedido_id: int = conexion.execute(
            """
            INSERT INTO pedidos (cliente, telefono, direccion, ciudad, creado_en)
            VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
            RETURNING id
            """,
            (cliente, telefono, direccion, ciudad),
        ).fetchone()["id"]
        for linea in lineas:
            _agregar_linea(conexion, pedido_id, linea["producto_id"], linea["cantidad"])
        return obtener_pedido(conexion, pedido_id)


def tiene_envios_vigentes(conexion: sqlite3.Connection, pedido_id: int) -> bool:
    return bool(
        conexion.execute(
            """
            SELECT EXISTS (SELECT 1 FROM envios
                           WHERE pedido_id = ? AND estado NOT IN ('cancelado', 'devuelto'))
            """,
            (pedido_id,),
        ).fetchone()[0]
    )


def actualizar_entrega(
    conexion: sqlite3.Connection,
    pedido_id: int,
    *,
    cliente: str,
    telefono: str,
    direccion: str,
    ciudad: str,
) -> sqlite3.Row | None:
    """Cambia los datos de entrega de un pedido sin envíos. None si no existe."""
    with transaccion(conexion):
        pedido: sqlite3.Row | None = obtener_pedido(conexion, pedido_id)
        if pedido is None:
            return None
        if pedido["cancelado_en"] is not None:
            raise PedidoYaCancelado
        if tiene_envios_vigentes(conexion, pedido_id):
            raise PedidoConEnvios
        conexion.execute(
            """
            UPDATE pedidos SET cliente = ?, telefono = ?, direccion = ?, ciudad = ?
            WHERE id = ?
            """,
            (cliente, telefono, direccion, ciudad, pedido_id),
        )
        return obtener_pedido(conexion, pedido_id)


def _agregar_linea(
    conexion: sqlite3.Connection, pedido_id: int, producto_id: int, cantidad: int
) -> None:
    """Descuenta el stock y guarda el precio actual. Requiere una transacción."""
    vendido: sqlite3.Row | None = conexion.execute(
        """
        UPDATE productos SET stock = stock - :cantidad
        WHERE id = :id AND activo AND stock >= :cantidad
        RETURNING precio_centavos
        """,
        {"id": producto_id, "cantidad": cantidad},
    ).fetchone()
    if vendido is None:
        producto: sqlite3.Row | None = obtener_producto(conexion, producto_id)
        if producto is None:
            raise ProductoInexistente(producto_id)
        if not producto["activo"]:
            raise ProductoInactivo(producto["nombre"])
        raise StockInsuficiente(producto["nombre"])
    conexion.execute(
        """
        INSERT INTO pedido_lineas (pedido_id, producto_id, cantidad, precio_centavos)
        VALUES (?, ?, ?, ?)
        """,
        (pedido_id, producto_id, cantidad, vendido["precio_centavos"]),
    )


def cancelar_pedido(conexion: sqlite3.Connection, pedido_id: int) -> sqlite3.Row | None:
    """Cancela el pedido y deja pendientes sus envíos. Devuelve None si no existe.

    Al stock vuelve ya lo que sigue en el almacén; lo demás, con cambiar_estado_envio.
    """
    with transaccion(conexion):
        pedido: sqlite3.Row | None = obtener_pedido(conexion, pedido_id)
        if pedido is None:
            return None
        if pedido["cancelado_en"] is not None:
            raise PedidoYaCancelado
        conexion.execute(
            """
            UPDATE pedidos SET cancelado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
            WHERE id = ?
            """,
            (pedido_id,),
        )
        for linea in _unidades_sin_enviar(conexion, pedido_id):
            _sumar_stock(conexion, linea["producto_id"], linea["sin_enviar"])
        conexion.execute(
            """
            UPDATE envios SET pendiente = CASE
                WHEN estado IN ('solicitado', 'preparando') THEN 'cancelar'
                WHEN estado IN ('en_transito', 'con_problema') THEN 'devolver'
            END
            WHERE pedido_id = ?
            """,
            (pedido_id,),
        )
        return obtener_pedido(conexion, pedido_id)


def _unidades_sin_enviar(
    conexion: sqlite3.Connection, pedido_id: int
) -> list[sqlite3.Row]:
    """Unidades de cada línea que no están en ningún envío vigente."""
    return conexion.execute(
        """
        SELECT l.id AS pedido_linea_id, l.producto_id, p.nombre, p.peso_gramos,
               l.cantidad - coalesce((
                   SELECT sum(el.cantidad) FROM envio_lineas el
                   JOIN envios e ON e.id = el.envio_id
                   WHERE el.pedido_linea_id = l.id
                     AND e.estado NOT IN ('cancelado', 'devuelto')
               ), 0) AS sin_enviar
        FROM pedido_lineas l JOIN productos p ON p.id = l.producto_id
        WHERE l.pedido_id = ?
        """,
        (pedido_id,),
    ).fetchall()


def _sumar_stock(conexion: sqlite3.Connection, producto_id: int, cantidad: int) -> None:
    conexion.execute(
        "UPDATE productos SET stock = stock + ? WHERE id = ?", (cantidad, producto_id)
    )


SELECT_ENVIOS = """
    SELECT id, pedido_id, guia, estado, servicio, creado_en, ultimo_estado_mcp,
           pendiente, aviso, costo_centavos, entrega_estimada
    FROM envios
"""

# A qué estados puede pasar cada uno. «devuelto» solo llega con confirmar_recepcion.
TRANSICIONES: dict[str, frozenset[str]] = {
    "solicitado": frozenset(
        {
            "preparando",
            "en_transito",
            "con_problema",
            "entregado",
            "devolucion_en_transito",
            "cancelado",
        }
    ),
    "preparando": frozenset(
        {
            "en_transito",
            "con_problema",
            "entregado",
            "devolucion_en_transito",
            "cancelado",
        }
    ),
    "en_transito": frozenset({"con_problema", "entregado", "devolucion_en_transito"}),
    "con_problema": frozenset({"en_transito", "entregado", "devolucion_en_transito"}),
    "devolucion_en_transito": frozenset({"entregado"}),
}


def listar_envios(
    conexion: sqlite3.Connection, estado: str | None = None
) -> list[sqlite3.Row]:
    return conexion.execute(
        SELECT_ENVIOS
        + " WHERE ? IS NULL OR estado = ? ORDER BY creado_en DESC, id DESC",
        (estado, estado),
    ).fetchall()


def listar_envios_abiertos(
    conexion: sqlite3.Connection, pedido_id: int | None = None
) -> list[sqlite3.Row]:
    return conexion.execute(
        SELECT_ENVIOS
        + """
        WHERE estado NOT IN ('entregado', 'cancelado', 'devuelto')
          AND (? IS NULL OR pedido_id = ?)
        ORDER BY id
        """,
        (pedido_id, pedido_id),
    ).fetchall()


def obtener_envio(conexion: sqlite3.Connection, envio_id: int) -> sqlite3.Row | None:
    return conexion.execute(SELECT_ENVIOS + " WHERE id = ?", (envio_id,)).fetchone()


def listar_lineas_envio(
    conexion: sqlite3.Connection, envio_id: int
) -> list[sqlite3.Row]:
    return conexion.execute(
        """
        SELECT l.producto_id, p.sku, p.nombre, el.cantidad
        FROM envio_lineas el
        JOIN pedido_lineas l ON l.id = el.pedido_linea_id
        JOIN productos p ON p.id = l.producto_id
        WHERE el.envio_id = ?
        ORDER BY l.id
        """,
        (envio_id,),
    ).fetchall()


def _validar_envio(
    conexion: sqlite3.Connection, pedido_id: int, lineas: dict[int, int]
) -> dict[int, sqlite3.Row]:
    """Comprueba que se puedan enviar esas unidades; devuelve las líneas del pedido."""
    pedido: sqlite3.Row | None = obtener_pedido(conexion, pedido_id)
    if pedido is None:
        raise PedidoInexistente
    if pedido["cancelado_en"] is not None:
        raise PedidoYaCancelado
    pendientes: dict[int, sqlite3.Row] = {
        fila["producto_id"]: fila for fila in _unidades_sin_enviar(conexion, pedido_id)
    }
    for producto_id, cantidad in lineas.items():
        fila: sqlite3.Row | None = pendientes.get(producto_id)
        if fila is None:
            raise ProductoInexistente(producto_id)
        if cantidad > fila["sin_enviar"]:
            raise UnidadesNoPendientes(fila["nombre"])
        if fila["peso_gramos"] <= 0:
            raise PesoFaltante(fila["nombre"])
    return pendientes


def peso_de_envio(
    conexion: sqlite3.Connection, pedido_id: int, lineas: dict[int, int]
) -> int:
    """Peso en gramos de un envío todavía sin crear."""
    pendientes: dict[int, sqlite3.Row] = _validar_envio(conexion, pedido_id, lineas)
    return sum(pendientes[p]["peso_gramos"] * n for p, n in lineas.items())


def crear_envio(
    conexion: sqlite3.Connection,
    *,
    pedido_id: int,
    lineas: dict[int, int],
    servicio: str,
) -> int:
    """Aparta unidades pendientes en un envío «solicitado» y devuelve su id."""
    with transaccion(conexion):
        pendientes: dict[int, sqlite3.Row] = _validar_envio(conexion, pedido_id, lineas)
        envio_id: int = conexion.execute(
            """
            INSERT INTO envios (pedido_id, estado, servicio, creado_en, actualizado_en)
            VALUES (?, 'solicitado', ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
                    strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
            """,
            (pedido_id, servicio),
        ).lastrowid
        conexion.executemany(
            "INSERT INTO envio_lineas (envio_id, pedido_linea_id, cantidad) VALUES (?, ?, ?)",
            [
                (envio_id, pendientes[producto_id]["pedido_linea_id"], cantidad)
                for producto_id, cantidad in lineas.items()
            ],
        )
        return envio_id


def datos_guia(conexion: sqlite3.Connection, envio_id: int) -> sqlite3.Row:
    """Destinatario, peso total y contenido de un envío."""
    return conexion.execute(
        """
        SELECT pe.cliente, pe.telefono, pe.direccion, pe.ciudad, e.servicio,
               sum(el.cantidad * p.peso_gramos) AS peso_gramos,
               group_concat(el.cantidad || ' × ' || p.nombre, ', ') AS contenido
        FROM envios e
        JOIN pedidos pe ON pe.id = e.pedido_id
        JOIN envio_lineas el ON el.envio_id = e.id
        JOIN pedido_lineas l ON l.id = el.pedido_linea_id
        JOIN productos p ON p.id = l.producto_id
        WHERE e.id = ?
        GROUP BY e.id
        """,
        (envio_id,),
    ).fetchone()


def descartar_envio(conexion: sqlite3.Connection, envio_id: int) -> None:
    """Borra un envío que nunca llegó al proveedor y libera sus unidades."""
    with transaccion(conexion):
        conexion.execute(
            """
            DELETE FROM envio_lineas WHERE envio_id IN
                (SELECT id FROM envios WHERE id = ? AND estado = 'solicitado')
            """,
            (envio_id,),
        )
        conexion.execute(
            "DELETE FROM envios WHERE id = ? AND estado = 'solicitado'", (envio_id,)
        )


def registrar_guia(
    conexion: sqlite3.Connection,
    envio_id: int,
    guia: str,
    transportista: str,
    costo_centavos: int | None,
    entrega_estimada: str | None,
) -> None:
    with transaccion(conexion):
        conexion.execute(
            """
            UPDATE envios SET guia = ?, transportista = ?, aviso = NULL,
                costo_centavos = ?, entrega_estimada = ?,
                estado = CASE estado WHEN 'solicitado' THEN 'preparando' ELSE estado END,
                actualizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
            WHERE id = ?
            """,
            (guia, transportista, costo_centavos, entrega_estimada, envio_id),
        )


def marcar_pendiente(
    conexion: sqlite3.Connection, envio_id: int, accion: str, estados: tuple[str, ...]
) -> bool:
    """Anota una cancelación o devolución por pedir. Devuelve False si no existe."""
    with transaccion(conexion):
        envio: sqlite3.Row | None = obtener_envio(conexion, envio_id)
        if envio is None:
            return False
        if envio["estado"] not in estados:
            raise EstadoEnvioInvalido(envio["estado"])
        conexion.execute(
            "UPDATE envios SET pendiente = ? WHERE id = ?", (accion, envio_id)
        )
        return True


def cambiar_estado_envio(
    conexion: sqlite3.Connection,
    envio_id: int,
    nuevo: str,
    estado_mcp: str | None = None,
    aviso: str | None = None,
) -> bool:
    """Aplica un estado del proveedor. Un salto hacia atrás solo deja el aviso."""
    with transaccion(conexion):
        envio: sqlite3.Row | None = obtener_envio(conexion, envio_id)
        if envio is None:
            return False
        actual: str = envio["estado"]
        valido: bool = nuevo == actual or nuevo in TRANSICIONES.get(actual, frozenset())
        if not valido:
            nuevo = actual
            aviso = aviso or f"El proveedor informa un estado no válido: {estado_mcp}"
        cambio: bool = nuevo != actual
        conexion.execute(
            """
            UPDATE envios SET estado = ?, ultimo_estado_mcp = coalesce(?, ultimo_estado_mcp),
                aviso = ?, pendiente = CASE WHEN ? THEN NULL ELSE pendiente END,
                sincronizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
                actualizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
            WHERE id = ?
            """,
            (
                nuevo,
                estado_mcp,
                aviso,
                cambio
                and nuevo in ("cancelado", "devolucion_en_transito", "entregado"),
                envio_id,
            ),
        )
        if cambio and nuevo == "cancelado":
            _reponer_si_cancelado(conexion, envio)
        return valido


def confirmar_recepcion(conexion: sqlite3.Connection, envio_id: int) -> bool:
    """Pasa una devolución a «devuelto». Devuelve False si el envío no existe."""
    with transaccion(conexion):
        envio: sqlite3.Row | None = obtener_envio(conexion, envio_id)
        if envio is None:
            return False
        if envio["estado"] != "devolucion_en_transito":
            raise EstadoEnvioInvalido(envio["estado"])
        conexion.execute(
            """
            UPDATE envios SET estado = 'devuelto', pendiente = NULL, aviso = NULL,
                actualizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
            WHERE id = ?
            """,
            (envio_id,),
        )
        _reponer_si_cancelado(conexion, envio)
        return True


def _reponer_si_cancelado(conexion: sqlite3.Connection, envio: sqlite3.Row) -> None:
    """Las unidades de un pedido cancelado que regresan al almacén vuelven al stock."""
    pedido: sqlite3.Row = obtener_pedido(conexion, envio["pedido_id"])
    if pedido["cancelado_en"] is None:
        return
    for linea in listar_lineas_envio(conexion, envio["id"]):
        _sumar_stock(conexion, linea["producto_id"], linea["cantidad"])


def listar_proveedores(
    conexion: sqlite3.Connection, busqueda: str = ""
) -> list[sqlite3.Row]:
    """Proveedores cuyo nombre o cuyos productos coinciden con la búsqueda."""
    return conexion.execute(
        """
        SELECT * FROM proveedores pr
        WHERE instr(normalizar(pr.nombre), normalizar(:busqueda)) > 0
           OR EXISTS (
               SELECT 1 FROM proveedor_productos pp
               JOIN productos p ON p.id = pp.producto_id
               WHERE pp.proveedor_id = pr.id
                 AND (instr(normalizar(p.nombre), normalizar(:busqueda)) > 0
                      OR instr(normalizar(p.sku), normalizar(:busqueda)) > 0)
           )
        ORDER BY normalizar(pr.nombre), pr.id
        """,
        {"busqueda": busqueda},
    ).fetchall()


def obtener_proveedor(
    conexion: sqlite3.Connection, proveedor_id: int
) -> sqlite3.Row | None:
    return conexion.execute(
        "SELECT * FROM proveedores WHERE id = ?", (proveedor_id,)
    ).fetchone()


def productos_de_proveedor(
    conexion: sqlite3.Connection, proveedor_id: int
) -> list[sqlite3.Row]:
    return conexion.execute(
        """
        SELECT p.id, p.nombre, p.sku
        FROM proveedor_productos pp
        JOIN productos p ON p.id = pp.producto_id
        WHERE pp.proveedor_id = ?
        ORDER BY normalizar(p.nombre), p.id
        """,
        (proveedor_id,),
    ).fetchall()


def _productos_existen(conexion: sqlite3.Connection, producto_ids: list[int]) -> bool:
    # json_each en vez de armar la lista de «?» con texto: todo va como parámetro.
    existentes: int = conexion.execute(
        "SELECT count(*) FROM productos WHERE id IN (SELECT value FROM json_each(?))",
        (json.dumps(producto_ids),),
    ).fetchone()[0]
    return existentes == len(set(producto_ids))


def _reemplazar_productos(
    conexion: sqlite3.Connection, proveedor_id: int, producto_ids: list[int]
) -> None:
    conexion.execute(
        "DELETE FROM proveedor_productos WHERE proveedor_id = ?", (proveedor_id,)
    )
    conexion.executemany(
        "INSERT INTO proveedor_productos (proveedor_id, producto_id) VALUES (?, ?)",
        [(proveedor_id, producto_id) for producto_id in producto_ids],
    )


def crear_proveedor(
    conexion: sqlite3.Connection,
    *,
    nombre: str,
    telefono: str,
    producto_ids: list[int],
) -> sqlite3.Row:
    """Crea el proveedor con sus productos, o no hace nada."""
    with transaccion(conexion):
        if not _productos_existen(conexion, producto_ids):
            raise ProductoInexistente
        proveedor_id: int = conexion.execute(
            "INSERT INTO proveedores (nombre, telefono) VALUES (?, ?) RETURNING id",
            (nombre, telefono),
        ).fetchone()["id"]
        _reemplazar_productos(conexion, proveedor_id, producto_ids)
        return obtener_proveedor(conexion, proveedor_id)


def actualizar_proveedor(
    conexion: sqlite3.Connection,
    proveedor_id: int,
    *,
    nombre: str | None,
    telefono: str | None,
    producto_ids: list[int] | None,
) -> sqlite3.Row | None:
    """Los campos en None conservan su valor. Devuelve None si no existe."""
    with transaccion(conexion):
        if obtener_proveedor(conexion, proveedor_id) is None:
            return None
        if producto_ids is not None and not _productos_existen(conexion, producto_ids):
            raise ProductoInexistente
        conexion.execute(
            """
            UPDATE proveedores SET
                nombre = coalesce(:nombre, nombre),
                telefono = coalesce(:telefono, telefono)
            WHERE id = :id
            """,
            {"nombre": nombre, "telefono": telefono, "id": proveedor_id},
        )
        if producto_ids is not None:
            _reemplazar_productos(conexion, proveedor_id, producto_ids)
        return obtener_proveedor(conexion, proveedor_id)


def borrar_proveedor(conexion: sqlite3.Connection, proveedor_id: int) -> bool:
    """Borra el proveedor y su lista de productos; los productos no se tocan."""
    with transaccion(conexion):
        borrados: int = conexion.execute(
            "DELETE FROM proveedores WHERE id = ?", (proveedor_id,)
        ).rowcount
        return borrados > 0


def listar_sucursales(
    conexion: sqlite3.Connection, busqueda: str = ""
) -> list[sqlite3.Row]:
    """Sucursales cuyo nombre, encargado o productos coinciden con la búsqueda."""
    return conexion.execute(
        """
        SELECT * FROM sucursales s
        WHERE instr(normalizar(s.nombre), normalizar(:busqueda)) > 0
           OR instr(normalizar(s.encargado), normalizar(:busqueda)) > 0
           OR EXISTS (
               SELECT 1 FROM sucursal_productos sp
               JOIN productos p ON p.id = sp.producto_id
               WHERE sp.sucursal_id = s.id
                 AND (instr(normalizar(p.nombre), normalizar(:busqueda)) > 0
                      OR instr(normalizar(p.sku), normalizar(:busqueda)) > 0)
           )
        ORDER BY normalizar(s.nombre), s.id
        """,
        {"busqueda": busqueda},
    ).fetchall()


def obtener_sucursal(
    conexion: sqlite3.Connection, sucursal_id: int
) -> sqlite3.Row | None:
    return conexion.execute(
        "SELECT * FROM sucursales WHERE id = ?", (sucursal_id,)
    ).fetchone()


def productos_de_sucursal(
    conexion: sqlite3.Connection, sucursal_id: int
) -> list[sqlite3.Row]:
    return conexion.execute(
        """
        SELECT p.id, p.nombre, p.sku
        FROM sucursal_productos sp
        JOIN productos p ON p.id = sp.producto_id
        WHERE sp.sucursal_id = ?
        ORDER BY normalizar(p.nombre), p.id
        """,
        (sucursal_id,),
    ).fetchall()


def _reemplazar_productos_de_sucursal(
    conexion: sqlite3.Connection, sucursal_id: int, producto_ids: list[int]
) -> None:
    conexion.execute(
        "DELETE FROM sucursal_productos WHERE sucursal_id = ?", (sucursal_id,)
    )
    conexion.executemany(
        "INSERT INTO sucursal_productos (sucursal_id, producto_id) VALUES (?, ?)",
        [(sucursal_id, producto_id) for producto_id in producto_ids],
    )


def crear_sucursal(
    conexion: sqlite3.Connection,
    *,
    nombre: str,
    telefono: str,
    encargado: str,
    horario: str,
    producto_ids: list[int],
) -> sqlite3.Row:
    """Crea la sucursal con sus productos, o no hace nada."""
    with transaccion(conexion):
        if not _productos_existen(conexion, producto_ids):
            raise ProductoInexistente
        sucursal_id: int = conexion.execute(
            """
            INSERT INTO sucursales (nombre, telefono, encargado, horario)
            VALUES (?, ?, ?, ?)
            RETURNING id
            """,
            (nombre, telefono, encargado, horario),
        ).fetchone()["id"]
        _reemplazar_productos_de_sucursal(conexion, sucursal_id, producto_ids)
        return obtener_sucursal(conexion, sucursal_id)


def actualizar_sucursal(
    conexion: sqlite3.Connection,
    sucursal_id: int,
    *,
    nombre: str | None,
    telefono: str | None,
    encargado: str | None,
    horario: str | None,
    producto_ids: list[int] | None,
) -> sqlite3.Row | None:
    """Los campos en None conservan su valor. Devuelve None si no existe."""
    with transaccion(conexion):
        if obtener_sucursal(conexion, sucursal_id) is None:
            return None
        if producto_ids is not None and not _productos_existen(conexion, producto_ids):
            raise ProductoInexistente
        conexion.execute(
            """
            UPDATE sucursales SET
                nombre = coalesce(:nombre, nombre),
                telefono = coalesce(:telefono, telefono),
                encargado = coalesce(:encargado, encargado),
                horario = coalesce(:horario, horario)
            WHERE id = :id
            """,
            {
                "nombre": nombre,
                "telefono": telefono,
                "encargado": encargado,
                "horario": horario,
                "id": sucursal_id,
            },
        )
        if producto_ids is not None:
            _reemplazar_productos_de_sucursal(conexion, sucursal_id, producto_ids)
        return obtener_sucursal(conexion, sucursal_id)


def borrar_sucursal(conexion: sqlite3.Connection, sucursal_id: int) -> bool:
    """Borra la sucursal y su lista de productos; los productos no se tocan."""
    with transaccion(conexion):
        borrados: int = conexion.execute(
            "DELETE FROM sucursales WHERE id = ?", (sucursal_id,)
        ).rowcount
        return borrados > 0


def listar_personal(
    conexion: sqlite3.Connection, busqueda: str = ""
) -> list[sqlite3.Row]:
    """Personal cuyo nombre o puesto coinciden con la búsqueda."""
    return conexion.execute(
        """
        SELECT * FROM personal
        WHERE instr(normalizar(nombre), normalizar(:busqueda)) > 0
           OR instr(normalizar(puesto), normalizar(:busqueda)) > 0
        ORDER BY normalizar(nombre), id
        """,
        {"busqueda": busqueda},
    ).fetchall()


def obtener_persona(
    conexion: sqlite3.Connection, persona_id: int
) -> sqlite3.Row | None:
    return conexion.execute(
        "SELECT * FROM personal WHERE id = ?", (persona_id,)
    ).fetchone()


def crear_persona(
    conexion: sqlite3.Connection,
    *,
    nombre: str,
    edad: int,
    puesto: str,
    antiguedad: int,
) -> sqlite3.Row:
    with transaccion(conexion):
        persona_id: int = conexion.execute(
            """
            INSERT INTO personal (nombre, edad, puesto, antiguedad)
            VALUES (?, ?, ?, ?)
            RETURNING id
            """,
            (nombre, edad, puesto, antiguedad),
        ).fetchone()["id"]
        return obtener_persona(conexion, persona_id)


def actualizar_persona(
    conexion: sqlite3.Connection,
    persona_id: int,
    *,
    nombre: str | None,
    edad: int | None,
    puesto: str | None,
    antiguedad: int | None,
) -> sqlite3.Row | None:
    """Los campos en None conservan su valor. Devuelve None si no existe."""
    with transaccion(conexion):
        if obtener_persona(conexion, persona_id) is None:
            return None
        conexion.execute(
            """
            UPDATE personal SET
                nombre = coalesce(:nombre, nombre),
                edad = coalesce(:edad, edad),
                puesto = coalesce(:puesto, puesto),
                antiguedad = coalesce(:antiguedad, antiguedad)
            WHERE id = :id
            """,
            {
                "nombre": nombre,
                "edad": edad,
                "puesto": puesto,
                "antiguedad": antiguedad,
                "id": persona_id,
            },
        )
        return obtener_persona(conexion, persona_id)


def borrar_persona(conexion: sqlite3.Connection, persona_id: int) -> bool:
    with transaccion(conexion):
        borrados: int = conexion.execute(
            "DELETE FROM personal WHERE id = ?", (persona_id,)
        ).rowcount
        return borrados > 0


def insertar_datos_ejemplo(
    conexion: sqlite3.Connection,
    *,
    productos: list[tuple[Any, ...]],
    pedidos: list[tuple[Any, ...]],
    pedido_lineas: list[tuple[Any, ...]],
    envios: list[tuple[Any, ...]],
    envio_lineas: list[tuple[Any, ...]],
) -> None:
    """Todo o nada, y solo en una base vacía, para no mezclarse con datos reales."""
    with transaccion(conexion):
        if conexion.execute(
            "SELECT EXISTS (SELECT 1 FROM productos) OR EXISTS (SELECT 1 FROM pedidos)"
        ).fetchone()[0]:
            raise BaseConDatos
        conexion.executemany(
            """
            INSERT INTO productos
                (id, nombre, sku, precio_centavos, stock, stock_minimo, activo,
                 peso_gramos)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            productos,
        )
        conexion.executemany(
            """
            INSERT INTO pedidos
                (id, cliente, telefono, direccion, creado_en, cancelado_en, ciudad)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            pedidos,
        )
        conexion.executemany(
            """
            INSERT INTO pedido_lineas
                (id, pedido_id, producto_id, cantidad, precio_centavos)
            VALUES (?, ?, ?, ?, ?)
            """,
            pedido_lineas,
        )
        conexion.executemany(
            """
            INSERT INTO envios
                (id, pedido_id, estado, guia, transportista, ultimo_estado_mcp,
                 sincronizado_en, creado_en, actualizado_en)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            envios,
        )
        conexion.executemany(
            """
            INSERT INTO envio_lineas (envio_id, pedido_linea_id, cantidad)
            VALUES (?, ?, ?)
            """,
            envio_lineas,
        )
