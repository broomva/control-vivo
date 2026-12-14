#!/usr/bin/env python3
"""Una matriz de selección para las tres herramientas de medir_uso.py.

Cada caso se escribe una vez y se ejerce en Claude, Codex y Gemini, cada uno en su
propio formato de registro. Cada sesión de prueba gasta 100 tokens; el caso dice si
deben contarse (100) o no (0). Corre con: python3 -I -B docs/linaje/test_medir_uso.py
MEDIR_USO=<ruta> la ejerce contra otra versión del medidor.
"""
import importlib.util, json, os, pathlib, sys, tempfile, time, unittest

RUTA = os.environ.get("MEDIR_USO") or str(pathlib.Path(__file__).with_name("medir_uso.py"))
_spec = importlib.util.spec_from_file_location("medir_uso", RUTA)
m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(m)

T = "2026-12-12T18:00:00Z"
T0, T1 = m.ts("2026-12-12T17:00:00Z"), m.ts("2026-12-13T00:00:00Z")
NEUTRO = "Revisa la regla del corte."
PROYECTO = "Revisa la regla del corte en control-vivo."


# Un turno del usuario es (tipo, texto): humano, herramienta (resultado de una
# herramienta) o inyectado (un bloque que la herramienta agrega sola).

class Claude:
    nombre = "claude"

    def escribir(self, raiz, carpeta, cwd, turnos, respuesta, ts=T, sid="s1"):
        d = pathlib.Path(raiz, carpeta)
        d.mkdir(parents=True, exist_ok=True)
        filas = []
        for tipo, texto in turnos:
            contenido = {"humano": [{"type": "text", "text": texto}],
                         "herramienta": [{"type": "tool_result", "tool_use_id": "t", "content": texto}],
                         "inyectado": [{"type": "text", "text": f"<system-reminder>{texto}</system-reminder>"}]}[tipo]
            filas.append({"type": "user", "cwd": cwd, "timestamp": ts, "message": {"role": "user", "content": contenido}})
        filas.append({"type": "assistant", "cwd": cwd, "timestamp": ts, "sessionId": sid, "requestId": "r-" + sid,
                      "message": {"id": "m-" + sid, "model": "claude-opus-5-5",
                                  "content": [{"type": "text", "text": respuesta}],
                                  "usage": {"input_tokens": 60, "output_tokens": 40}}})
        (d / f"{sid}.jsonl").write_text("".join(json.dumps(f) + "\n" for f in filas))

    def medir(self, raiz, incluir=()):
        return m.claude([raiz], T0, T1, list(incluir))


class Codex:
    nombre = "codex"

    def escribir(self, raiz, carpeta, cwd, turnos, respuesta, ts=T, sid="s1"):
        d = pathlib.Path(raiz, carpeta)
        d.mkdir(parents=True, exist_ok=True)
        filas = [{"type": "session_meta", "timestamp": ts, "payload": {"cwd": cwd}},
                 {"type": "turn_context", "timestamp": ts, "payload": {"cwd": cwd, "model": "gpt-6.2-sol"}}]
        for tipo, texto in turnos:
            if tipo == "herramienta":
                filas.append({"type": "response_item", "timestamp": ts,
                              "payload": {"type": "function_call_output", "output": texto}})
                continue
            bloque = texto if tipo == "humano" else f"<environment_context><cwd>{texto}</cwd></environment_context>"
            filas.append({"type": "response_item", "timestamp": ts,
                          "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": bloque}]}})
        filas.append({"type": "response_item", "timestamp": ts,
                      "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": respuesta}]}})
        filas.append({"type": "event_msg", "timestamp": ts, "payload": {"type": "token_count", "info": {
            "total_token_usage": {"input_tokens": 60, "cached_input_tokens": 0, "output_tokens": 40}}}})
        (d / f"rollout-{sid}.jsonl").write_text("".join(json.dumps(f) + "\n" for f in filas))

    def medir(self, raiz, incluir=()):
        return m.codex([raiz], T0, T1, list(incluir))


class Gemini:
    nombre = "gemini"

    def escribir(self, raiz, carpeta, cwd, turnos, respuesta, ts=T, sid="s1"):
        d = pathlib.Path(raiz, "tmp", carpeta.replace("/", "_"), "chats")
        d.mkdir(parents=True, exist_ok=True)
        filas = []
        for tipo, texto in turnos:
            contenido = {"humano": [{"text": texto}],
                         "herramienta": [{"functionResponse": {"name": "leer", "response": {"output": texto}}}],
                         "inyectado": [{"text": f"<system-reminder>{texto}</system-reminder>"}]}[tipo]
            filas.append({"type": "user", "cwd": cwd, "timestamp": ts, "content": contenido})
        filas.append({"type": "gemini", "id": "g-" + sid, "model": "gemini-4-neon", "timestamp": ts, "content": respuesta,
                      "tokens": {"input": 60, "cached": 0, "output": 40, "thoughts": 0}})
        (d / f"{sid}.jsonl").write_text("".join(json.dumps(f) + "\n" for f in filas))

    def medir(self, raiz, incluir=()):
        return m.gemini([raiz], T0, T1, list(incluir))


PROVEEDORES = (Claude(), Codex(), Gemini())

# (nombre, carpeta, cwd, turnos, respuesta, incluir, tokens esperados)
CASOS = [
    ("ruta nombra el proyecto", "x-control-vivo", "/w/otro", [("humano", NEUTRO)], "listo", (), 100),
    ("carpeta de trabajo nombra el proyecto", "x", "/w/control-vivo", [("humano", NEUTRO)], "listo", (), 100),
    ("--incluir en la ruta", "orq-a3f3", "/w/otro", [("humano", NEUTRO)], "listo", ("a3f3",), 100),
    ("la persona nombra el proyecto", "x", "/w/otro", [("humano", PROYECTO)], "listo", (), 100),
    ("nada lo nombra", "x", "/w/otro", [("humano", NEUTRO)], "listo", (), 0),
    ("solo la respuesta del modelo lo nombra", "x", "/w/otro", [("humano", NEUTRO)], PROYECTO, (), 0),
    ("solo un resultado de herramienta lo nombra", "x", "/w/otro",
     [("humano", NEUTRO), ("herramienta", PROYECTO)], "listo", (), 0),
    ("solo un bloque inyectado lo nombra", "x", "/w/otro",
     [("inyectado", PROYECTO), ("humano", NEUTRO)], "listo", (), 0),
    ("la persona lo nombra en un bloque con contexto inyectado", "x", "/w/otro",
     [("humano", "<environment_context><cwd>/w/otro</cwd></environment_context>\n" + PROYECTO)], "listo", (), 100),
    ("solo el contexto inyectado dentro de un bloque humano lo nombra", "x", "/w/otro",
     [("humano", NEUTRO + "\n<environment_context><cwd>/w/control-vivo</cwd></environment_context>")], "listo", (), 0),
    ("solo las instrucciones del repositorio lo nombran", "x", "/w/otro",
     [("humano", "# AGENTS.md instructions for /w/control-vivo\n\n<INSTRUCTIONS>control-vivo</INSTRUCTIONS>"),
      ("humano", NEUTRO)], "listo", (), 0),
    ("el quinto mensaje humano lo nombra", "x", "/w/otro",
     [("humano", NEUTRO)] * 4 + [("humano", PROYECTO)], "listo", (), 0),
    ("el cuarto mensaje humano lo nombra tras herramientas e inyecciones", "x", "/w/otro",
     [("inyectado", NEUTRO)] + [("herramienta", NEUTRO)] * 5 + [("humano", NEUTRO)] * 3 + [("humano", PROYECTO)],
     "listo", (), 100),
]


def total(agg):
    return sum(sum(c.values()) for c in agg.values())


class Matriz(unittest.TestCase):
    def test_seleccion(self):
        for prov in PROVEEDORES:
            for nombre, carpeta, cwd, turnos, respuesta, incluir, esperado in CASOS:
                with self.subTest(proveedor=prov.nombre, caso=nombre), tempfile.TemporaryDirectory() as raiz:
                    prov.escribir(raiz, carpeta, cwd, turnos, respuesta)
                    agg, ses = prov.medir(raiz, incluir)
                    self.assertEqual(total(agg), esperado)
                    self.assertEqual(sum(len(s) for s in ses.values()), 1 if esperado else 0)

    def test_fecha_sin_zona_es_utc(self):
        """16:30 sin zona es UTC y cae antes de la ventana (17:00Z). Leída como hora
        de Bogotá serían las 21:30Z y entraría."""
        previa = os.environ.get("TZ")
        os.environ["TZ"] = "America/Bogota"
        time.tzset()
        try:
            for prov in PROVEEDORES:
                with self.subTest(proveedor=prov.nombre), tempfile.TemporaryDirectory() as raiz:
                    prov.escribir(raiz, "x-control-vivo", "/w/control-vivo", [("humano", PROYECTO)], "listo",
                                  ts="2026-12-12T16:30:00")
                    self.assertEqual(total(prov.medir(raiz)[0]), 0)
        finally:
            if previa is None:
                os.environ.pop("TZ", None)
            else:
                os.environ["TZ"] = previa
            time.tzset()

    def test_una_sesion_no_se_cuenta_dos_veces(self):
        """Claude copia mensajes entre archivos al reanudar; Gemini puede repetir un id."""
        with tempfile.TemporaryDirectory() as raiz:
            for carpeta in ("a-control-vivo", "b-control-vivo"):
                Claude().escribir(raiz, carpeta, "/w/control-vivo", [("humano", PROYECTO)], "listo")
            self.assertEqual(total(Claude().medir(raiz)[0]), 100)
        with tempfile.TemporaryDirectory() as raiz:
            Gemini().escribir(raiz, "x-control-vivo", "/w/control-vivo", [("humano", PROYECTO)], "listo")
            f = next(pathlib.Path(raiz, "tmp").glob("*/chats/*.jsonl"))
            f.write_text(f.read_text() + f.read_text().splitlines()[-1] + "\n")
            self.assertEqual(total(Gemini().medir(raiz)[0]), 100)

    def test_entradas_sin_id_se_suman(self):
        """Sin id no hay con qué fundirlas: dos entradas sin id son dos usos."""
        for prov, quitar in ((Claude(), ("message", "id")), (Gemini(), (None, "id"))):
            with self.subTest(proveedor=prov.nombre), tempfile.TemporaryDirectory() as raiz:
                prov.escribir(raiz, "x-control-vivo", "/w/control-vivo", [("humano", PROYECTO)], "listo")
                f = next(pathlib.Path(raiz).rglob("*.jsonl"))
                filas = [json.loads(l) for l in f.read_text().splitlines()]
                ultima = filas[-1]
                (ultima[quitar[0]] if quitar[0] else ultima).pop(quitar[1])
                ultima.pop("requestId", None)
                f.write_text("".join(json.dumps(o) + "\n" for o in filas + [ultima]))
                self.assertEqual(total(prov.medir(raiz)[0]), 200)

    def test_fecha_ilegible_no_detiene_la_medicion(self):
        with tempfile.TemporaryDirectory() as raiz:
            for prov in PROVEEDORES:
                prov.escribir(raiz, "x-control-vivo", "/w/control-vivo", [("humano", PROYECTO)], "listo",
                              ts=1765562400, sid="malo")
                self.assertEqual(total(prov.medir(raiz)[0]), 0)

    def test_claude_mensaje_meta_no_es_humano(self):
        """Claude guarda como mensaje del usuario, marcado isMeta, el texto de una
        habilidad o un aviso que cargó la herramienta."""
        with tempfile.TemporaryDirectory() as raiz:
            Claude().escribir(raiz, "x", "/w/otro", [("humano", NEUTRO)], "listo")
            f = pathlib.Path(raiz, "x", "s1.jsonl")
            meta = {"type": "user", "isMeta": True, "cwd": "/w/otro", "timestamp": T,
                    "message": {"role": "user", "content": [{"type": "text", "text": PROYECTO}]}}
            f.write_text(json.dumps(meta) + "\n" + f.read_text())
            self.assertEqual(total(Claude().medir(raiz)[0]), 0)

    def test_codex_sin_cambio_no_crea_fila(self):
        with tempfile.TemporaryDirectory() as raiz:
            Codex().escribir(raiz, "x", "/w/control-vivo", [("humano", PROYECTO)], "listo")
            f = next(pathlib.Path(raiz, "x").glob("*.jsonl"))
            ultima = f.read_text().splitlines()[-1]
            f.write_text(f.read_text() + ultima + "\n")
            agg, _ = Codex().medir(raiz)
            self.assertEqual(total(agg), 100)
            self.assertEqual(list(agg), ["gpt-6.2-sol"])

    def test_codex_atribuye_por_modelo_y_ventana(self):
        """Una sesión que empieza antes de la ventana y cambia de modelo: el total
        acumulado previo no cuenta, cada diferencia va al modelo de su turno y lo que
        pasa después de la ventana tampoco cuenta."""
        def evento(ts, entrada):
            return {"type": "event_msg", "timestamp": ts, "payload": {"type": "token_count", "info": {
                "total_token_usage": {"input_tokens": entrada, "cached_input_tokens": 0, "output_tokens": 0}}}}
        def turno(ts, modelo):
            return {"type": "turn_context", "timestamp": ts, "payload": {"cwd": "/w/control-vivo", "model": modelo}}
        filas = [turno("2026-12-12T16:00:00Z", "gpt-6.2-astra"), evento("2026-12-12T16:30:00Z", 500),
                 evento("2026-12-12T18:00:00Z", 600),
                 turno("2026-12-12T19:00:00Z", "gpt-6.2-sol"), evento("2026-12-12T19:30:00Z", 700),
                 evento("2026-12-13T01:00:00Z", 5000)]
        with tempfile.TemporaryDirectory() as raiz:
            f = pathlib.Path(raiz, "rollout-x.jsonl")
            f.write_text("".join(json.dumps(o) + "\n" for o in filas))
            agg, _ = Codex().medir(raiz)
            self.assertEqual({k: sum(c.values()) for k, c in agg.items()}, {"gpt-6.2-astra": 100, "gpt-6.2-sol": 100})

    def test_sin_carpeta_de_trabajo_no_falla(self):
        with tempfile.TemporaryDirectory() as raiz:
            for prov in PROVEEDORES:
                prov.escribir(raiz, "y", None, [("humano", NEUTRO)], "listo", sid="nulo")
                self.assertEqual(total(prov.medir(raiz)[0]), 0)


if __name__ == "__main__":
    unittest.main(verbosity=1)
