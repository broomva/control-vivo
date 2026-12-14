#!/usr/bin/env python3
"""Mide los tokens que usaron los agentes de Control Vivo y su costo a precio de lista.

Lee los registros locales de sesión de cada herramienta, en las carpetas que se le pasen:
  --claude DIR   transcripciones de Claude Code (*.jsonl con message.usage)
  --codex DIR    sesiones de Codex (rollout-*.jsonl con eventos token_count)
  --gemini DIR   carpeta .gemini (tmp/*/chats/*.jsonl con campo tokens)
Una regla de selección para las tres (sesion_cuenta): la sesión cuenta si su ruta o su
carpeta de trabajo nombran control-vivo, si su ruta contiene --incluir (por ejemplo, el id
de la sesión del orquestador), o si alguno de los cuatro primeros mensajes que escribió la
persona nombra control-vivo; no cuentan las respuestas del modelo, los resultados de
herramientas ni las instrucciones que inyecta la herramienta. Es una heurística: una sesión
que nombra el proyecto de pasada cuenta entera. La prueba test_medir_uso.py la ejerce en
las tres herramientas. Solo cuentan los mensajes dentro de la ventana --desde/--hasta (UTC, ISO).
Imprime JSON con tokens y costo por proveedor y modelo.

Precios en USD por token, tomados del documento de tarifas de modelos (formato LiteLLM)
que usa T3 Code, leído el 12 de diciembre de 2026. Es precio de lista: Claude y Codex
corrieron con suscripción, así que no es lo facturado. Escrituras de caché de Claude a la
tarifa de 1 hora. Sin recargos de contexto largo ni de prioridad, así que el costo es una
cota inferior para Codex.
"""
import argparse, collections, datetime, glob, json, os, re

PRECIOS = {
    "claude-opus-5-5": dict(i=4e-6, o=2e-5, cr=2e-7, cw=8e-6),
    "claude-fable-5-2": dict(i=8e-6, o=4e-5, cr=2e-7, cw=1.6e-5),
    "claude-sonnet-5-5": dict(i=2e-6, o=1e-5, cr=1e-7, cw=4e-6),
    "claude-haiku-5-5": dict(i=1e-7, o=5e-7, cr=1e-8, cw=2e-7),
    "gpt-6.3-astra": dict(i=8e-6, o=4e-5, cr=4e-7, cw=0),
    "gpt-6.2-astra": dict(i=8e-6, o=4e-5, cr=4e-7, cw=0),
    "gpt-6.2-sol": dict(i=2e-6, o=1e-5, cr=1e-7, cw=0),
    "gemini-4-neon": dict(i=3e-6, o=1.5e-5, cr=1.5e-7, cw=0),
    "gemini-4-hydrogen": dict(i=1.5e-6, o=7.5e-6, cr=7.5e-8, cw=0),
}


def ts(s):
    """Fecha ISO a segundos; sin zona horaria se toma UTC, no la del equipo."""
    d = datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        d = d.replace(tzinfo=datetime.timezone.utc)
    return d.timestamp()


# Secciones que la herramienta mete en el turno del usuario sin que la persona
# las escribiera (instrucciones del repositorio, contexto del entorno, avisos).
# Se quitan donde aparezcan, también en medio de un bloque que escribió la persona.
INYECTADO = re.compile(r"# AGENTS\.md instructions for [^\n]*|"
                       r"<(INSTRUCTIONS|environment_context|user_instructions|system-reminder)>.*?</\1>", re.S)


def texto_humano(contenido):
    """Los textos que escribió la persona en un mensaje del usuario, en el formato de
    cualquiera de las tres herramientas: una cadena, o una lista de bloques de la que
    solo cuentan los que traen text. Quedan fuera los resultados de herramientas, que
    no traen text, y las secciones que inyecta la herramienta."""
    if isinstance(contenido, str):
        bloques = [contenido]
    elif isinstance(contenido, list):
        bloques = [b["text"] for b in contenido if isinstance(b, dict) and isinstance(b.get("text"), str)]
    else:
        bloques = []
    textos = (INYECTADO.sub("", b).strip() for b in bloques)
    return [t for t in textos if t]


def sesion_cuenta(ruta, cwds, mensajes, incluir):
    """La única regla de selección, igual para las tres herramientas: la sesión cuenta
    si su ruta nombra control-vivo o contiene --incluir, si alguna carpeta de trabajo
    nombra control-vivo, o si alguno de los cuatro primeros mensajes que escribió la
    persona nombra control-vivo. Lo que respondió el modelo nunca cuenta."""
    if "control-vivo" in ruta or any(x in ruta for x in incluir):
        return True
    if any("control-vivo" in (c or "") for c in cwds):
        return True
    humanos = [t for t in (texto_humano(m) for m in mensajes) if t][:4]
    return any("control-vivo" in t for textos in humanos for t in textos)


def archivos(dirs, patron, recursivo=True):
    """Archivos únicos por ruta real: carpetas que se solapan no cuentan doble."""
    vistos = set()
    for d in dirs:
        for f in glob.glob(os.path.join(d, patron), recursive=recursivo):
            real = os.path.realpath(f)
            if real not in vistos:
                vistos.add(real)
                yield f


def registros(f):
    with open(f, errors="replace") as h:
        for linea in h:
            try:
                o = json.loads(linea)
            except ValueError:
                continue
            if isinstance(o, dict):
                yield o


def dentro(o, t0, t1):
    """Un registro con fecha ausente o ilegible no cuenta y no detiene la medición."""
    try:
        return t0 <= ts(o["timestamp"]) <= t1
    except (KeyError, TypeError, ValueError, AttributeError):
        return False


# Cada herramienta solo traduce su formato a (carpetas de trabajo, mensajes del
# usuario en orden, eventos de uso dentro de la ventana). Un evento es
# (modelo, contador, clave para no contarlo dos veces o None, id de sesión).

def leer_claude(f, t0, t1):
    cwds, mensajes, eventos = [], [], []
    for o in registros(f):
        cwds.append(o.get("cwd"))
        m = o.get("message") or {}
        if o.get("type") == "user" and not o.get("isMeta"):
            mensajes.append(m.get("content", ""))
        u = m.get("usage")
        if not u or not dentro(o, t0, t1) or m.get("model") == "<synthetic>":
            continue
        clave = (m.get("id"), o.get("requestId"))
        c = collections.Counter(entrada=u.get("input_tokens", 0), salida=u.get("output_tokens", 0),
                                escritura_cache=u.get("cache_creation_input_tokens", 0),
                                cache=u.get("cache_read_input_tokens", 0))
        eventos.append((m.get("model", "?"), c, None if clave == (None, None) else ("claude",) + clave,
                        o.get("sessionId") or f))
    return cwds, mensajes, eventos


def leer_codex(f, t0, t1):
    """Cada token_count trae el total acumulado de la sesión; la diferencia con el
    anterior se atribuye al modelo vigente en ese turno."""
    campos = ("input_tokens", "cached_input_tokens", "output_tokens")
    cwds, mensajes, eventos = [], [], []
    modelo, previo = "?", dict.fromkeys(campos, 0)
    for o in registros(f):
        p = o.get("payload") or {}
        if o.get("type") == "session_meta":
            cwds.append(p.get("cwd"))
        elif o.get("type") == "turn_context":
            cwds.append(p.get("cwd"))
            modelo = p.get("model") or modelo
        elif o.get("type") == "response_item" and p.get("role") == "user":
            mensajes.append(p.get("content", ""))
        elif o.get("type") == "event_msg" and p.get("type") == "token_count" and p.get("info"):
            total = p["info"].get("total_token_usage")
            if not total:
                continue
            d = {k: max(total.get(k, 0) - previo[k], 0) for k in campos}
            previo = {k: total.get(k, 0) for k in campos}
            if dentro(o, t0, t1) and any(d.values()):
                c = collections.Counter(entrada=d["input_tokens"] - d["cached_input_tokens"],
                                        cache=d["cached_input_tokens"], salida=d["output_tokens"])
                eventos.append((modelo, c, None, f))
    return cwds, mensajes, eventos


def leer_gemini(f, t0, t1):
    cwds, mensajes, eventos = [], [], []
    for o in registros(f):
        cwds.append(o.get("cwd"))
        if o.get("type") == "user":
            mensajes.append(o.get("content", ""))
        tk = o.get("tokens")
        if not tk or not dentro(o, t0, t1):
            continue
        c = collections.Counter(entrada=tk.get("input", 0) - tk.get("cached", 0), cache=tk.get("cached", 0),
                                salida=tk.get("output", 0) + tk.get("thoughts", 0))
        eventos.append((o.get("model", "?"), c, None if o.get("id") is None else ("gemini", f, o["id"]), f))
    return cwds, mensajes, eventos


def medir(leer, dirs, patron, t0, t1, incluir, recursivo=True):
    agg = collections.defaultdict(collections.Counter)
    ses = collections.defaultdict(set)
    vistos = set()
    for f in archivos(dirs, patron, recursivo):
        if os.path.getmtime(f) < t0:
            continue
        cwds, mensajes, eventos = leer(f, t0, t1)
        if not sesion_cuenta(f, cwds, mensajes, incluir):
            continue
        for modelo, c, clave, sesion in eventos:
            if clave is not None:
                if clave in vistos:
                    continue
                vistos.add(clave)
            agg[modelo].update(c)
            ses[modelo].add(sesion)
    return agg, ses


def claude(dirs, t0, t1, incluir):
    return medir(leer_claude, dirs, "**/*.jsonl", t0, t1, incluir)


def codex(dirs, t0, t1, incluir):
    return medir(leer_codex, dirs, "**/*.jsonl", t0, t1, incluir)


def gemini(dirs, t0, t1, incluir):
    return medir(leer_gemini, dirs, "tmp/*/chats/*.jsonl", t0, t1, incluir, recursivo=False)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--claude", action="append", default=[])
    a.add_argument("--codex", action="append", default=[])
    a.add_argument("--gemini", action="append", default=[])
    a.add_argument("--incluir", action="append", default=[])
    a.add_argument("--desde", default="2026-12-12T17:00:00Z")
    a.add_argument("--hasta", default=datetime.datetime.now(datetime.timezone.utc).isoformat())
    x = a.parse_args()
    t0, t1 = ts(x.desde), ts(x.hasta)
    salida = []
    for prov, (agg, ses) in [
        ("Claude", claude(x.claude, t0, t1, x.incluir)),
        ("Codex", codex(x.codex, t0, t1, x.incluir)),
        ("Gemini", gemini(x.gemini, t0, t1, x.incluir)),
    ]:
        for modelo, c in agg.items():
            p = PRECIOS.get(modelo)
            usd = None
            if p:
                usd = round(c["entrada"] * p["i"] + c["cache"] * p["cr"] + c["escritura_cache"] * p["cw"] + c["salida"] * p["o"], 2)
            salida.append(dict(proveedor=prov, modelo=modelo, sesiones=len(ses[modelo]), usd=usd, total=sum(c.values()), **c))
    print(json.dumps(salida, indent=1))


if __name__ == "__main__":
    main()
