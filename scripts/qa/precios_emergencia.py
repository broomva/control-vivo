"""Precios de referencia y proveedores atipicos: emergencia frente a compra normal.

Solo datos abiertos de datos.gov.co. Los crudos se guardan en una carpeta
temporal que se borra al final; al archivo de salida solo llegan agregados, sin
nombres ni documentos. Aporte del carril de QA (Jc) para el GovTech Hackathon 2026.

Uso:  python -I scripts/qa/precios_emergencia.py salida.md   (entre 15 y 21 minutos)
"""

import json
import re
import shutil
import statistics
import sys
import tempfile
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import date, datetime

BASE = "https://www.datos.gov.co/resource"
DESDE = "2023-01-01"
HOY = date.today().isoformat()

TVEC_ITEMS = "3hdv-smhz"
TVEC_ORDENES = "rgxm-mmea"
SECOP_CONTRATOS = "jbjy-vk9h"
SECOP_PROVEEDORES = "qmzu-gj57"

TMP = tempfile.mkdtemp(prefix="precios_emerg_")


def norm(t):
    t = unicodedata.normalize("NFD", str(t or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", t.upper()).strip()


def soql(dataset, params, page=50000):
    """Descarga paginada. Devuelve la lista de filas."""
    filas, offset = [], 0
    while True:
        q = dict(params)
        q["$limit"] = str(page)
        q["$offset"] = str(offset)
        q.setdefault("$order", ":id")
        url = f"{BASE}/{dataset}.json?" + urllib.parse.urlencode(q)
        for intento in range(8):
            try:
                with urllib.request.urlopen(url, timeout=180) as r:
                    lote = json.load(r)
                break
            except Exception as e:  # red inestable: se reintenta la descarga, no una prueba
                if intento == 7:
                    raise
                time.sleep(5 * (intento + 1))
        filas.extend(lote)
        if len(lote) < page:
            return filas
        offset += page


# ---------------------------------------------------------------- familias
FAMILIAS = {
    "colchoneta": {
        "tvec_like": ["COLCHONETA"],
        "si": r"\bCOLCHONETA",
        "no": r"FORRO|PROTECTOR|FUNDA|REPUESTO",
        "secop_like": ["%COLCHONETA%"],
    },
    "kit de aseo": {
        "tvec_like": ["KIT DE ASEO", "KIT ASEO", "KIT DE HIGIENE"],
        "si": r"KIT\s+(DE\s+)?(ASEO|HIGIENE)",
        "no": r"$^",
        "secop_like": ["%KIT% DE ASEO%", "%KITS DE ASEO%", "%KIT% DE HIGIENE%"],
    },
    "agua para consumo": {
        "tvec_like": ["AGUA"],
        "si": r"\bAGUA\b.*(BOLSA|BOTELL|GARRAF|PET\b|\d\s*ML\b|\bML\b|\d\s*(L|LT|LTS|LITROS?)\b)",
        "no": (
            r"AGUACATE|AGUARDIENTE|COLONIA|OXIGENADA|DESTILADA|DESIONIZADA|TOALLA|CALENTADOR|"
            r"DISPENSADOR|FILTRO|TANQUE|PURIFICADOR|MANGUERA|BOMBA|TERMO|JABON|MICELAR|ROSAS|"
            r"TERMAL|HERVIDOR|CANECA|BEBEDERO|LLAVE|GRIFO|PRUEBA DE AGUA|BASE AGUA|BASE DE AGUA|"
            r"PINTURA|MARCADOR|TINTA|AGUAPANELA|AGUA PANELA|SABORIZADA|TONICA|CONDENSADOR|"
            r"BOTA|CHALECO|PISTOLA|HIDROLAVADORA|LIMPIADOR|DESMANCHADOR|ACEITE|REFRIGERANTE|"
            r"MAQUINA|PLANTA|SERVICIO|CARROTANQUE|SISTEMA|EQUIPO|NEVERA|ENFRIADOR|SUMINISTRO DE|ALQUILER|"
            r"MOTOBOMBA|HIDRANTE|CONTADOR|MEDIDOR|VALVULA|TUBO|BIDON VACIO|ENVASE VACIO|CAJA DE AGUA"
        ),
        "secop_like": ["%AGUA POTABLE%", "%AGUA EN BOLSA%", "%AGUA EMBOTELLADA%", "%AGUA PARA CONSUMO%"],
        "secop_no": r"ACUEDUCTO|ALCANTARILLADO|SERVICIOS? PUBLICOS?|TRATAMIENTO|PTAP|PLANTA|REDES|TUBERIA|POZO|ANALISIS|LABORATORIO|MUESTRA|CALIDAD DEL AGUA|OPTIMIZACION|CONSTRUCCION|INTERVENTORIA|ESTUDIOS? Y DISEN|MANTENIMIENTO",
    },
    "mercado o kit alimentario": {
        "tvec_like": ["MERCADO", "KIT ALIMENT", "KIT DE ALIMENT", "PAQUETE ALIMENT", "KIT NUTRICIONAL"],
        "si": r"\bMERCADO\b|KIT\s+(DE\s+)?ALIMENT|PAQUETE\s+ALIMENT|KIT\s+NUTRICIONAL",
        "no": r"JUGUETE|CAJA VACIA|MERCADO LIBRE|SUPERMERCADO|CARRITO|DIDACTIC|BOLSA|CANASTA PLASTICA",
        "secop_like": ["%MERCADOS%", "%KIT% ALIMENTARIO%", "%PAQUETE% ALIMENTARIO%", "%AYUDA% ALIMENTARIA%"],
        "secop_no": r"ESTUDIOS? DE MERCADO|PLAZAS? DE MERCADO|GALERIA|SUPERMERCADO|MERCADOS? CAMPESINO|MERCADEO|MERCADOS? DE CAPITAL|MERCADO LABORAL|MERCADOS? INTERNACIONAL|FERIA|PUBLICIDAD|MARKETING|ALIMENTACION ESCOLAR|PAE\b",
    },
    "carpa": {
        "tvec_like": ["CARPA"],
        "si": r"\bCARPA",
        "no": r"SOBRECARPA|ACCESORIO|ESTACA|REPUESTO|LONA PARA|BOLSA PARA|CARPAS? PARA EVENTO",
        "secop_like": ["%CARPA%"],
        "secop_no": r"EVENTO|FERIA|FESTIVAL|CONCIERTO|LOGISTICA DE|CARPAS? PARA (LA|EL|LOS|LAS) (CELEBRACION|FERIA|FESTIVAL)",
    },
}

EMERG_AGREG = re.compile(r"EMERG|DESASTR")
EMERG_ENTIDAD = re.compile(r"GESTION DEL RIESGO|UNGRD|RIESGO DE DESASTRES|DEFENSA CIVIL|CRUZ ROJA")

EMERG_OBJETO = re.compile(
    r"URGENCIA MANIFIESTA|CALAMIDAD|DESASTRE|DAMNIFICAD|EMERGENCIA (SANITARIA|ECONOMICA|SOCIAL|INVERNAL|HUMANITARIA)|"
    r"ATENCION (DE LA |A LA |DE |A )?(LA )?EMERGENCIA|AYUDA HUMANITARIA|ATENCION HUMANITARIA|OLA INVERNAL|"
    r"FENOMENO DE LA NI|FENOMENO DEL NI|INUNDACION|SISMO|TERREMOTO|AVALANCHA|DESLIZAMIENTO|REMOCION EN MASA|"
    r"INCENDIO FORESTAL|INCENDIOS FORESTALES|COVID|SARS|PANDEMIA|VENDAVAL|CRECIENTE|EMERGENCIA"
)
RUIDO_OBJETO = re.compile(
    r"PLAN(ES)? DE EMERGENCIA|BRIGADA|SALIDA DE EMERGENCIA|ILUMINACION DE EMERGENCIA|LUCES DE EMERGENCIA|"
    r"SERVICIO DE URGENCIAS|EMERGENCIA(S)? MEDICA|BOTON DE EMERGENCIA|PLANTA DE EMERGENCIA|DUCHA DE EMERGENCIA|"
    r"SEÑALIZACION|SENALIZACION"
)


ESTRICTO = re.compile(
    r"URGENCIA MANIFIESTA|CALAMIDAD|DESASTRE|DAMNIFICAD|AYUDA HUMANITARIA|ATENCION HUMANITARIA|OLA INVERNAL|"
    r"FENOMENO DE LA NI|FENOMENO DEL NI|INUNDACION|SISMO|TERREMOTO|AVALANCHA|DESLIZAMIENTO|REMOCION EN MASA|"
    r"INCENDIOS? FORESTAL|VENDAVAL|EMERGENCIA (INVERNAL|HUMANITARIA)"
)


def es_estricto(fila):
    if norm(fila.get("justificacion_modalidad_de")) == "URGENCIA MANIFIESTA":
        return True
    texto = norm(fila.get("objeto_del_contrato")) + " " + norm(fila.get("descripcion_del_proceso"))
    return bool(ESTRICTO.search(texto))


def es_emergencia_secop(fila):
    if norm(fila.get("justificacion_modalidad_de")) == "URGENCIA MANIFIESTA":
        return True
    texto = norm(fila.get("objeto_del_contrato")) + " " + norm(fila.get("descripcion_del_proceso"))
    if not EMERG_OBJETO.search(texto):
        return False
    # Solo ruido ("plan de emergencias", "brigada"...) no cuenta como emergencia declarada.
    sin_ruido = RUIDO_OBJETO.sub(" ", texto)
    return bool(EMERG_OBJETO.search(sin_ruido))


def resumen(valores):
    v = sorted(valores)
    if not v:
        return None
    p50 = statistics.median(v)
    p90 = statistics.quantiles(v, n=10, method="inclusive")[-1] if len(v) >= 2 else v[0]
    return {"n": len(v), "min": v[0], "p50": p50, "p90": p90, "max": v[-1]}


def cop(x):
    return f"{round(x):,}".replace(",", ".")


# ---------------------------------------------------------------- TVEC
descartadas_unidad = [0]


def tvec():
    filas = {}
    for fam, cfg in FAMILIAS.items():
        likes = " OR ".join(f"upper(item) like '%{k}%'" for k in cfg["tvec_like"])
        lote = soql(TVEC_ITEMS, {
            "$select": "orden_de_compra,fecha,item,price,qty,unidad_de_medida,:id",
            "$where": f"fecha >= '{DESDE}' AND ({likes})",
        })
        si, no = re.compile(cfg["si"]), re.compile(cfg["no"])
        for f in lote:
            d = norm(f.get("item"))
            if si.search(d) and not no.search(d):
                try:
                    precio = float(f["price"])
                except (KeyError, ValueError):
                    continue
                if precio <= 0:
                    continue
                unidad = norm(f.get("unidad_de_medida"))
                if not unidad or re.match(r"^[0-9.,]+\s*METROS?$", unidad):
                    descartadas_unidad[0] += 1
                    continue
                filas[f[":id"]] = {"fam": fam, "orden": f.get("orden_de_compra"), "precio": precio,
                                   "unidad": norm(f.get("unidad_de_medida")) or "SIN UNIDAD",
                                   "anio": (f.get("fecha") or "")[:4]}
    ordenes = sorted({f["orden"] for f in filas.values() if f["orden"]})
    info = {}
    for i in range(0, len(ordenes), 150):
        ids = ",".join(f"'{o}'" for o in ordenes[i:i + 150])
        for o in soql(TVEC_ORDENES, {"$select": "identificador_de_la_orden,agregacion,entidad",
                                     "$where": f"identificador_de_la_orden in ({ids})"}):
            info[o["identificador_de_la_orden"]] = o
    for f in filas.values():
        o = info.get(f["orden"], {})
        agre, ent = norm(o.get("agregacion")), norm(o.get("entidad"))
        f["grupo"] = "emergencia" if (EMERG_AGREG.search(agre) or EMERG_ENTIDAD.search(ent)) else "normal"
        f["con_orden"] = bool(o)
    return list(filas.values()), len(ordenes), len(info)


# ---------------------------------------------------------------- SECOP II: valor de contrato por familia
def secop_familias():
    out = {}
    for fam, cfg in FAMILIAS.items():
        likes = " OR ".join(f"upper(objeto_del_contrato) like '{k}'" for k in cfg["secop_like"])
        lote = soql(SECOP_CONTRATOS, {
            "$select": "id_contrato,valor_del_contrato,justificacion_modalidad_de,objeto_del_contrato,descripcion_del_proceso",
            "$where": f"fecha_de_firma >= '{DESDE}' AND ({likes})",
        })
        vistos, g = set(), defaultdict(list)
        excl = re.compile(cfg.get("secop_no", r"$^"))
        for f in lote:
            if excl.search(norm(f.get("objeto_del_contrato"))):
                continue
            if f.get("id_contrato") in vistos:
                continue
            vistos.add(f.get("id_contrato"))
            try:
                v = float(f.get("valor_del_contrato") or 0)
            except ValueError:
                continue
            if v < 100_000:
                continue
            g["emergencia" if es_emergencia_secop(f) else "normal"].append(v)
        out[fam] = g
    return out


# ---------------------------------------------------------------- SECOP II: proveedores atipicos en emergencia
def secop_atipicos():
    # El filtro del servidor busca los mismos terminos que es_emergencia_secop, en el objeto
    # y en la descripcion del proceso; el filtro local despues quita el ruido.
    terminos = ["EMERGENCIA", "CALAMIDAD", "DESASTRE", "DAMNIFICAD", "HUMANITARIA", "OLA INVERNAL",
                "FEN_MENO DE LA NI", "FEN_MENO DEL NI", "INUNDACI", "SISMO", "TERREMOTO", "AVALANCHA",
                "DESLIZAMIENTO", "REMOCI_N EN MASA", "INCENDIO% FORESTAL", "VENDAVAL", "CRECIENTE",
                "COVID", "SARS", "PANDEMIA", "URGENCIA MANIFIESTA"]
    campos = ["objeto_del_contrato", "descripcion_del_proceso"]
    ors = " OR ".join(f"upper({c}) like '%{t}%'" for c in campos for t in terminos)
    w = f"fecha_de_firma >= '{DESDE}' AND (justificacion_modalidad_de = 'Urgencia manifiesta' OR {ors})"
    lote = soql(SECOP_CONTRATOS, {
        "$select": "id_contrato,documento_proveedor,tipodocproveedor,tipo_de_contrato,departamento,valor_del_contrato,"
                   "fecha_de_firma,justificacion_modalidad_de,objeto_del_contrato,descripcion_del_proceso",
        "$where": w,
    })
    vistos, contratos = set(), []
    for f in lote:
        if f.get("id_contrato") in vistos or not es_emergencia_secop(f):
            continue
        vistos.add(f.get("id_contrato"))
        doc = re.sub(r"\D", "", str(f.get("documento_proveedor") or ""))
        if not doc or set(doc) == {"0"}:
            continue
        try:
            v = float(f.get("valor_del_contrato") or 0)
        except ValueError:
            v = 0.0
        contratos.append({"doc": doc, "tipodoc": norm(f.get("tipodocproveedor")), "tipo": norm(f.get("tipo_de_contrato")),
                          "depto": norm(f.get("departamento")), "valor": v, "firma": (f.get("fecha_de_firma") or "")[:10],
                          "urgencia": norm(f.get("justificacion_modalidad_de")) == "URGENCIA MANIFIESTA",
                          "estricto": es_estricto(f)})
    por_prov = defaultdict(list)
    for c in contratos:
        por_prov[c["doc"]].append(c)

    # Fecha de registro en SECOP II: solo se consulta para documentos tipo NIT, que son los unicos
    # que usa la senal de registro reciente. Ninguna cedula sale en la URL de una consulta.
    docs = sorted({c["doc"] for c in contratos if "NIT" in c["tipodoc"]})
    creacion = {}
    for i in range(0, len(docs), 150):
        ids = ",".join(f"'{d}'" for d in docs[i:i + 150])
        for p in soql(SECOP_PROVEEDORES, {"$select": "nit,fecha_creacion", "$where": f"nit in ({ids})"}):
            d = re.sub(r"\D", "", str(p.get("nit") or ""))
            fc = (p.get("fecha_creacion") or "")[:10]
            if d and fc and (d not in creacion or fc < creacion[d]):
                creacion[d] = fc

    def dias(a, b):
        return (datetime.fromisoformat(b) - datetime.fromisoformat(a)).days

    def senales(cs_all):
        por = defaultdict(list)
        for c in cs_all:
            por[c["doc"]].append(c)
        total = sum(c["valor"] for c in cs_all)
        r = {"contratos": len(cs_all), "proveedores": len(por), "valor": total,
             "urgencia_manifiesta": sum(c["urgencia"] for c in cs_all)}
        # Registro reciente: solo personas juridicas (NIT) en contratos que no son de prestacion de servicios;
        # una persona natural que presta servicios suele registrarse justo antes de firmar y no es atipico.
        jur = {d: [c for c in cs if "NIT" in c["tipodoc"] and "PRESTACION DE SERVICIOS" not in c["tipo"]]
               for d, cs in por.items()}
        jur = {d: cs for d, cs in jur.items() if cs}
        r["jur_proveedores"] = len(jur)
        r["jur_con_fecha"] = sum(1 for d in jur if d in creacion)
        reg30 = reg7 = 0
        for d, cs in jur.items():
            firmas = [c["firma"] for c in cs if c["firma"]]
            if d not in creacion or not firmas:
                continue
            delta = dias(creacion[d], min(firmas))
            reg30 += 0 <= delta <= 30
            reg7 += 0 <= delta <= 7
        r["registro_30d"], r["registro_7d"] = reg30, reg7
        bienes = re.compile(r"SUMINISTRO|COMPRAVENTA|OBRA")
        pn = [c for c in cs_all if "CEDULA" in c["tipodoc"] and bienes.search(c["tipo"])]
        r["pn_bienes_contratos"] = len(pn)
        r["pn_bienes_proveedores"] = len({c["doc"] for c in pn})
        r["pn_bienes_valor"] = sum(c["valor"] for c in pn)
        r["multi_depto_3"] = sum(1 for cs in por.values() if len({c["depto"] for c in cs if c["depto"]}) >= 3)
        r["con_10_o_mas"] = sum(1 for cs in por.values() if len(cs) >= 10)
        vp = sorted((sum(c["valor"] for c in cs) for cs in por.values()), reverse=True)
        top = max(1, len(vp) // 100)
        r["top1pct_n"] = top
        r["top1pct_share"] = sum(vp[:top]) / total if total else 0
        r["top10_share"] = sum(vp[:10]) / total if total else 0
        return r

    return {"amplio": senales(contratos), "estricto": senales([c for c in contratos if c["estricto"]])}


# ---------------------------------------------------------------- informe
def main(salida):
    t0 = time.time()
    try:
        items, n_ordenes, n_ordenes_info = tvec()
        sec = secop_familias()
        at = secop_atipicos()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)

    L = []
    L.append(f"# Precios de referencia y proveedores atípicos: emergencia frente a compra normal ({HOY})\n")
    L.append("Solo agregados. Sin nombres, documentos ni proveedores. Las filas crudas se procesaron en memoria y en una carpeta temporal que se borró al terminar.\n")
    L.append("## Fuentes y fecha de cada cifra\n")
    L.append(f"Todas las cifras se consultaron el **{HOY}** en la API pública de datos.gov.co (SoQL). Periodo: compras y contratos con fecha desde el **{DESDE}**. Valores en pesos corrientes, sin ajustar por inflación.\n")
    L.append(f"- **TVEC - Compras por ítem** (`{TVEC_ITEMS}`): precio unitario por ítem de orden de compra de la Tienda Virtual del Estado Colombiano. Fuente de las secciones A.")
    L.append(f"- **Tienda Virtual del Estado Colombiano - Consolidado** (`{TVEC_ORDENES}`): instrumento de agregación y entidad de cada orden, para separar emergencia de compra normal. Se actualizó hasta octubre de 2026, así que las órdenes más recientes pueden quedar sin instrumento y cuentan como normales.")
    L.append(f"- **SECOP II - Contratos Electrónicos** (`{SECOP_CONTRATOS}`): valor total de cada contrato. Fuente de las secciones B y C.")
    L.append(f"- **SECOP II - Proveedores Registrados** (`{SECOP_PROVEEDORES}`): fecha de registro de cada proveedor en SECOP II. Fuente de la sección C.\n")
    L.append("## Qué cuenta como emergencia\n")
    L.append("Cualquier emergencia en el país, no solo el sismo, identificada por palabras clave o por la justificación de urgencia manifiesta (no se cruzó con las declaratorias):")
    L.append("- **TVEC:** la orden se hizo con un instrumento de emergencia (su agregación dice «emergencia» o «desastre», por ejemplo «APM Riesgo y Emergencias», «Atención a Emergencias» o los de COVID-19), o la compró una entidad de gestión del riesgo (UNGRD, oficinas o fondos de gestión del riesgo, Defensa Civil o Cruz Roja).")
    L.append("- **SECOP II:** el contrato se justificó por urgencia manifiesta, o su objeto o la descripción del proceso mencionan una emergencia o una calamidad: emergencia, calamidad, desastre, damnificados, ayuda humanitaria, ola invernal, fenómeno de La Niña o de El Niño, inundación, sismo, avalancha, deslizamiento, incendio forestal, vendaval o COVID-19. Se descarta el ruido («plan de emergencias», «brigada», «iluminación de emergencia», «servicio de urgencias»).")
    L.append("- Todo lo demás cuenta como **compra normal**. Se buscó por palabras clave, así que es una aproximación.\n")

    L.append("## A. Precio unitario en la Tienda Virtual (TVEC)\n")
    L.append(f"Ítems aceptados: {len(items)}, de {n_ordenes} órdenes; {n_ordenes_info} órdenes tienen instrumento y entidad en el consolidado. Cada familia se separa por la unidad de medida que trae la fuente, porque un precio por caja no se compara con uno por unidad. Solo se muestran las unidades con 5 compras o más. Se descartaron {descartadas_unidad[0]} filas con la unidad vacía o rota (por ejemplo «0.55 metros»).\n")
    L.append("| Familia | Unidad | Grupo | Compras | Mínimo | Mediana | P90 | Máximo |")
    L.append("|---|---|---|---|---|---|---|---|")
    g = defaultdict(list)
    for f in items:
        g[(f["fam"], f["unidad"], f["grupo"])].append(f["precio"])
    unidades = Counter((f["fam"], f["unidad"]) for f in items)
    for fam in FAMILIAS:
        filas_fam = [(u, n) for (fa, u), n in unidades.most_common() if fa == fam and n >= 5]
        if not filas_fam:
            L.append(f"| {fam} | — | — | 0 | — | — | — | — |")
        for u, _ in filas_fam:
            for grupo in ("emergencia", "normal"):
                r = resumen(g.get((fam, u, grupo), []))
                if r:
                    L.append(f"| {fam} | {u.lower()} | {grupo} | {r['n']} | {cop(r['min'])} | {cop(r['p50'])} | {cop(r['p90'])} | {cop(r['max'])} |")
                else:
                    L.append(f"| {fam} | {u.lower()} | {grupo} | 0 | — | — | — | — |")
    L.append("\nOjo: cada familia mezcla presentaciones (tamaños de carpa, colchonetas de distinta medida, agua en bolsa, botella o garrafón, mercados de distinto contenido). La mediana sirve como orden de magnitud, no como banda para bloquear. La banda que usa el repo (`docs/precios-de-referencia.md`) es más estricta: acepta solo descripciones exactas.\n")
    L.append("Hallazgo: en la Tienda Virtual casi no quedan compras marcadas como de emergencia; solo los kits de aseo tienen un grupo de emergencia con tamaño útil. Las entidades compran en emergencia sobre todo por contratación directa en SECOP II, no por la Tienda Virtual (en el sismo, el 95,7 % de los contratos fue directo; ver el Atlas).\n")

    L.append("## B. Valor total de los contratos en SECOP II\n")
    L.append("SECOP II no publica el precio unitario: este es el **valor total de cada contrato** cuyo objeto menciona el bien (se excluyen acueducto, plazas o estudios de mercado y carpas para eventos, y los contratos de menos de $100.000). Un contrato puede incluir otros bienes y cantidades muy distintas, así que mide el tamaño del contrato, no el precio.\n")
    L.append("| Familia | Grupo | Contratos | Mínimo | Mediana | P90 | Máximo |")
    L.append("|---|---|---|---|---|---|---|")
    for fam in FAMILIAS:
        for grupo in ("emergencia", "normal"):
            r = resumen(sec[fam].get(grupo, []))
            if r:
                L.append(f"| {fam} | {grupo} | {r['n']} | {cop(r['min'])} | {cop(r['p50'])} | {cop(r['p90'])} | {cop(r['max'])} |")
            else:
                L.append(f"| {fam} | {grupo} | 0 | — | — | — | — |")

    L.append("\n## C. Proveedores atípicos en contratos de emergencia (SECOP II, todo el país)\n")
    L.append("Dos niveles. **Estricto:** contratos justificados por urgencia manifiesta (es la justificación de la modalidad, no una declaratoria de desastre) o cuyo objeto o descripción mencionan una calamidad (calamidad, desastre, damnificados, ayuda humanitaria, ola invernal, fenómeno de La Niña o de El Niño, inundación, sismo, avalancha, deslizamiento, incendio forestal o vendaval). **Amplio:** lo anterior más cualquier mención de «emergencia» o de COVID-19 (puede meter gasto rutinario de bomberos o de salud). Las consultas no tienen fecha final ni insumo congelado: otra corrida puede dar otras cifras.\n")
    L.append("Son **señales para revisar**, no irregularidades probadas.\n")
    e, a = at["estricto"], at["amplio"]
    L.append("| | Estricto | Amplio |")
    L.append("|---|---|---|")
    L.append(f"| Contratos de emergencia desde {DESDE} | {e['contratos']} | {a['contratos']} |")
    L.append(f"| Valor (COP) | {cop(e['valor'])} | {cop(a['valor'])} |")
    L.append(f"| … justificados por urgencia manifiesta | {e['urgencia_manifiesta']} | {a['urgencia_manifiesta']} |")
    L.append(f"| Proveedores distintos | {e['proveedores']} | {a['proveedores']} |")
    L.append(f"| Proveedores registrados con NIT en contratos que no son de prestación de servicios (con fecha de registro en SECOP II). El NIT no prueba persona jurídica | {e['jur_proveedores']} ({e['jur_con_fecha']}) | {a['jur_proveedores']} ({a['jur_con_fecha']}) |")
    L.append(f"| … registrados en SECOP II 30 días o menos antes de su primer contrato que cumple el filtro en esta muestra | {e['registro_30d']} | {a['registro_30d']} |")
    L.append(f"| … 7 días o menos antes | {e['registro_7d']} | {a['registro_7d']} |")
    L.append(f"| Personas naturales (con cédula) en contratos de suministro, compraventa u obra | {e['pn_bienes_proveedores']} personas · {e['pn_bienes_contratos']} contratos · ${cop(e['pn_bienes_valor'])} | {a['pn_bienes_proveedores']} personas · {a['pn_bienes_contratos']} contratos · ${cop(a['pn_bienes_valor'])} |")
    L.append(f"| Proveedores con contratos de emergencia en 3 departamentos o más | {e['multi_depto_3']} | {a['multi_depto_3']} |")
    L.append(f"| Proveedores con 10 contratos de emergencia o más | {e['con_10_o_mas']} | {a['con_10_o_mas']} |")
    L.append(f"| Parte del valor en el 1 % de proveedores más grandes | {e['top1pct_share']*100:.1f} % ({e['top1pct_n']} proveedores) | {a['top1pct_share']*100:.1f} % ({a['top1pct_n']} proveedores) |")
    L.append(f"| Parte del valor en los 10 proveedores más grandes | {e['top10_share']*100:.1f} % | {a['top10_share']*100:.1f} % |")
    L.append("\nLímites: la fecha de registro solo existe para quien está en el conjunto de proveedores registrados. Un mismo proveedor puede aparecer con documentos escritos de forma distinta. No se cruzaron sanciones: el conjunto abierto de multas que se encontró es de SECOP I.\n")
    L.append(f"_Generado por `scripts/qa/precios_emergencia.py` en {round(time.time()-t0)} s._\n")
    with open(salida, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L))
    print("\n".join(L))


if __name__ == "__main__":
    main(sys.argv[1])
