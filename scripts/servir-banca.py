#!/usr/bin/env python3
"""Servidor local da banca com suporte a Range (o Safari exige 206 para tocar vídeo/áudio; o `python3 -m http.server` não tem).
Uso: python3 scripts/servir-banca.py [pasta] [porta]   (padrão: data/qualidade/r22, 8765)  ->  http://localhost:8765/banca-video-14.html"""
import os, re, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class H(SimpleHTTPRequestHandler):
    def send_head(self):
        rng = self.headers.get("Range")
        path = self.translate_path(self.path)
        if not rng or not os.path.isfile(path):
            return super().send_head()
        m = re.match(r"bytes=(\d*)-(\d*)", rng)
        if not m:
            return super().send_head()
        size = os.path.getsize(path)
        ini = int(m.group(1)) if m.group(1) else max(0, size - int(m.group(2)))
        fim = int(m.group(2)) if m.group(1) and m.group(2) else size - 1
        fim = min(fim, size - 1)
        if ini > fim:
            self.send_error(416); return None
        f = open(path, "rb"); f.seek(ini)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {ini}-{fim}/{size}")
        self.send_header("Content-Length", str(fim - ini + 1))
        self.end_headers()
        self._restante = fim - ini + 1
        return f

    def copyfile(self, source, outputfile):
        n = getattr(self, "_restante", None)
        if n is None:
            return super().copyfile(source, outputfile)
        self._restante = None
        try:
            while n > 0:
                b = source.read(min(65536, n))
                if not b: break
                outputfile.write(b); n -= len(b)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def log_message(self, *a): pass

if __name__ == "__main__":
    pasta = sys.argv[1] if len(sys.argv) > 1 else "data/qualidade/r22"
    porta = int(sys.argv[2]) if len(sys.argv) > 2 else 8765
    os.chdir(pasta)
    ThreadingHTTPServer(("127.0.0.1", porta), H).serve_forever()
