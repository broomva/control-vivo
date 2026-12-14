#!/usr/bin/env python3
"""Mide los tokens que usaron los agentes de Control Vivo y su costo a precio de lista.

Lee los registros locales de sesión de cada herramienta, en las carpetas que se le pasen:
  --claude DIR   transcripciones de Claude Code (*.jsonl con message.usage)
  --codex DIR    sesiones de Codex (rollout-*.jsonl con eventos token_count)
  --gemini DIR   carpeta .gemini (tmp/*/chats/*.jsonl con campo tokens)
Una sesión cuenta si su carpeta de trabajo o sus primeros mensajes del usuario nombran
control-vivo, o si su ruta contiene --incluir (por ejemplo, el id de la sesión del
orquestador). Solo cuentan los mensajes dentro de la ventana --desde/--hasta (UTC, ISO).
Imprime JSON con tokens y costo por proveedor y modelo.

Precios en USD por token, tomados del documento de tarifas de modelos (formato LiteLLM)
que usa T3 Code, leído el 12 de diciembre de 2026. Es precio de lista: Claude y Codex
corrieron con suscripción, así que no es lo facturado. Escrituras de caché de Claude a la
tarifa de 1 hora. Sin recargos de contexto largo ni de prioridad, así que el costo es una
cota inferior para Codex.
"""
import argparse, collections, datetime, glob, json, os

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


def texto_humano(contenido):
    """Solo lo que escribió la persona: sin resultados de herramientas."""
    if isinstance(contenido, str):
        return contenido
    if isinstance(contenido, list):
        return [b for b in contenido if isinstance(b, dict) and b.get("type") == "text"]
    return ""


def archivos(dirs, patron, recursivo=True):
    """Archivos únicos por ruta real: carpetas que se solapan no cuentan doble."""
    vistos = set()
    for d in dirs:
        for f in glob.glob(os.path.join(d, patron), recursive=recursivo):
            real = os.path.realpath(f)
            if real not in vistos:
                vistos.add(real)
                yield f


def dentro(o, t0, t1):
    return bool(o.get("timestamp")) and t0 <= ts(o["timestamp"]) <= t1


def nombra_proyecto(contenido):
    return "control-vivo" in json.dumps(contenido, ensure_ascii=False)


def claude(dirs, t0, t1, incluir):
    agg = collections.defaultdict(collections.Counter)
    ses = collections.defaultdict(set)
    vistos = set()
    for f in archivos(dirs, "**/*.jsonl"):
        if os.path.getmtime(f) < t0:
            continue
        # La sesión cuenta por su ruta, su carpeta de trabajo o sus
        # primeros mensajes del usuario; se decide tras leer el archivo.
        incluida = "control-vivo" in f or any(x in f for x in incluir)
        usuarios, candidatos = 0, []
        for linea in open(f, errors="replace"):
            try:
                o = json.loads(linea)
            except ValueError:
                continue
            if "control-vivo" in (o.get("cwd") or ""):
                incluida = True
            m = o.get("message") or {}
            humano = texto_humano(m.get("content", "")) if o.get("type") == "user" else ""
            if humano and usuarios < 4:
                usuarios += 1
                incluida = incluida or nombra_proyecto(humano)
            if m.get("usage") and dentro(o, t0, t1):
                candidatos.append(o)
        if not incluida:
            continue
        for o in candidatos:
            m, u = o["message"], o["message"]["usage"]
            clave = (m.get("id"), o.get("requestId"))
            if m.get("model") == "<synthetic>" or (clave != (None, None) and clave in vistos):
                continue
            vistos.add(clave)
            c = agg[m.get("model", "?")]
            c["entrada"] += u.get("input_tokens", 0)
            c["salida"] += u.get("output_tokens", 0)
            c["escritura_cache"] += u.get("cache_creation_input_tokens", 0)
            c["cache"] += u.get("cache_read_input_tokens", 0)
            ses[m.get("model", "?")].add(o.get("sessionId") or f)
    return agg, ses


def codex(dirs, t0, t1, incluir):
    """Suma por evento: cada token_count trae el total acumulado de la sesión; la
    diferencia con el anterior se atribuye al modelo vigente en ese turno y solo
    cuenta si el evento cae dentro de la ventana."""
    agg = collections.defaultdict(collections.Counter)
    ses = collections.defaultdict(set)
    campos = ("input_tokens", "cached_input_tokens", "output_tokens")
    for f in archivos(dirs, "**/*.jsonl"):
        if os.path.getmtime(f) < t0:
            continue
        incluida = any(x in f for x in incluir)
        modelo, previo, n, deltas = "?", dict.fromkeys(campos, 0), 0, []
        for linea in open(f, errors="replace"):
            try:
                o = json.loads(linea)
            except ValueError:
                continue
            p = o.get("payload") or {}
            if o.get("type") == "session_meta":
                incluida = incluida or "control-vivo" in (p.get("cwd") or "")
            elif o.get("type") == "turn_context" and p.get("model"):
                modelo = p["model"]
            elif o.get("type") == "response_item" and p.get("role") == "user" and n < 4:
                n += 1
                incluida = incluida or nombra_proyecto(p.get("content", ""))
            elif o.get("type") == "event_msg" and p.get("type") == "token_count" and p.get("info"):
                total = p["info"].get("total_token_usage")
                if not total:
                    continue
                delta = {k: max(total.get(k, 0) - previo[k], 0) for k in campos}
                previo = {k: total.get(k, 0) for k in campos}
                if dentro(o, t0, t1) and any(delta.values()):
                    deltas.append((modelo, delta))
        if not incluida:
            continue
        for modelo, delta in deltas:
            c = agg[modelo]
            c["entrada"] += delta["input_tokens"] - delta["cached_input_tokens"]
            c["cache"] += delta["cached_input_tokens"]
            c["salida"] += delta["output_tokens"]
            ses[modelo].add(f)
    return agg, ses


def gemini(dirs, t0, t1, incluir):
    """Igual que Claude: la sesión cuenta por su ruta o por sus primeros
    mensajes del usuario, nunca por lo que respondió el modelo."""
    agg = collections.defaultdict(collections.Counter)
    ses = collections.defaultdict(set)
    for f in archivos(dirs, "tmp/*/chats/*.jsonl", recursivo=False):
        if os.path.getmtime(f) < t0:
            continue
        incluida = "control-vivo" in f or any(x in f for x in incluir)
        usuarios, vistos, candidatos = 0, set(), []
        for linea in open(f, errors="replace"):
            try:
                o = json.loads(linea)
            except ValueError:
                continue
            if not isinstance(o, dict):
                continue
            if o.get("type") == "user" and usuarios < 4:
                usuarios += 1
                incluida = incluida or nombra_proyecto(o.get("content", ""))
            tk = o.get("tokens")
            if not tk or not dentro(o, t0, t1):
                continue
            if o.get("id") is not None:
                if o["id"] in vistos:
                    continue
                vistos.add(o["id"])
            candidatos.append(o)
        if not incluida:
            continue
        for o in candidatos:
            tk = o["tokens"]
            c = agg[o.get("model", "?")]
            c["entrada"] += tk.get("input", 0) - tk.get("cached", 0)
            c["cache"] += tk.get("cached", 0)
            c["salida"] += tk.get("output", 0) + tk.get("thoughts", 0)
            ses[o.get("model", "?")].add(f)
    return agg, ses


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
