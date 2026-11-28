"""Escanea un .pt (zip con pickle) SIN cargarlo: lista los módulos que el pickle
importaría al deserializarse y marca los que no son de torch/ultralytics/numpy."""
import pickletools, sys, zipfile, collections
PERMITIDOS = ("torch", "ultralytics", "collections", "numpy", "_codecs", "copyreg", "__builtin__.set", "builtins.set",
              "builtins.slice", "builtins.dict", "builtins.list", "builtins.tuple", "builtins.frozenset", "pathlib", "datetime")
PELIGROSOS = ("os", "posix", "nt", "subprocess", "sys", "socket", "shutil", "builtins.eval", "builtins.exec",
              "builtins.getattr", "builtins.__import__", "builtins.compile", "builtins.open", "runpy", "importlib", "pty", "requests", "urllib")
for ruta in sys.argv[1:]:
    z = zipfile.ZipFile(ruta)
    pk = [n for n in z.namelist() if n.endswith(".pkl")]
    otros = [n for n in z.namelist() if not (n.endswith(".pkl") or "/data/" in n or n.endswith(("version", "byteorder", ".format_version", ".storage_alignment", "serialization_id")))]
    globs = collections.Counter()
    for n in pk:
        ops = list(pickletools.genops(z.read(n)))
        strings = []
        for op, arg, _ in ops:
            if op.name in ("SHORT_BINUNICODE", "BINUNICODE", "UNICODE"):
                strings.append(arg)
            if op.name == "GLOBAL":
                globs[arg.replace(" ", ".")] += 1
            if op.name == "STACK_GLOBAL" and len(strings) >= 2:
                globs[f"{strings[-2]}.{strings[-1]}"] += 1
    raros = {g: c for g, c in globs.items() if not g.startswith(PERMITIDOS)}
    malos = {g: c for g, c in globs.items() if g.startswith(PELIGROSOS) and not g.startswith(PERMITIDOS)}
    print(f"\n{ruta}\n  pickles={pk} otros_archivos={otros[:5]}\n  imports distintos={len(globs)}  fuera_de_lista={len(raros)}  PELIGROSOS={malos or 'ninguno'}")
    for g in sorted(raros)[:15]:
        print("   ?", g)
