#!/usr/bin/env python3
"""测试用最小 WebDAV 服务（PUT/GET/DELETE/MKCOL/PROPFIND + Basic 认证）"""
import base64
import email.utils
import http.server
import os
import posixpath
import shutil
import socketserver
import sys
import urllib.parse

ROOT = os.environ.get('DAV_ROOT', '/tmp/davroot')
USER = 'davtest'
PWD = 'davpass'
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8931


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def _auth_ok(self):
        h = self.headers.get('Authorization', '')
        if not h.startswith('Basic '):
            return False
        try:
            u, p = base64.b64decode(h[6:]).decode('utf-8').split(':', 1)
        except Exception:
            return False
        return u == USER and p == PWD

    def _path(self):
        p = urllib.parse.unquote(urllib.parse.urlparse(self.path).path)
        p = posixpath.normpath(p).lstrip('/')
        return os.path.join(ROOT, p)

    def _send(self, code, body=b'', ctype='text/plain; charset=utf-8'):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if body and self.command != 'HEAD':
            self.wfile.write(body)

    def _check(self):
        if not self._auth_ok():
            self.send_response(401)
            self.send_header('WWW-Authenticate', 'Basic realm="dav"')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return False
        return True

    def do_PUT(self):
        if not self._check():
            return
        n = int(self.headers.get('Content-Length', 0))
        data = self.rfile.read(n)
        path = self._path()
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(data)
        self._send(201)

    def do_GET(self):
        if not self._check():
            return
        path = self._path()
        if not os.path.isfile(path):
            self._send(404)
            return
        with open(path, 'rb') as f:
            self._send(200, f.read(), 'application/octet-stream')

    def do_DELETE(self):
        if not self._check():
            return
        path = self._path()
        if os.path.isfile(path):
            os.remove(path)
            self._send(204)
        elif os.path.isdir(path):
            shutil.rmtree(path)
            self._send(204)
        else:
            self._send(404)

    def do_MKCOL(self):
        if not self._check():
            return
        os.makedirs(self._path(), exist_ok=True)
        self._send(201)

    def do_PROPFIND(self):
        if not self._check():
            return
        n = int(self.headers.get('Content-Length', 0) or 0)
        if n:
            self.rfile.read(n)
        path = self._path()
        depth = self.headers.get('Depth', '1')
        entries = []
        if os.path.isdir(path):
            entries.append((self.path, os.path.getsize(path) if os.path.isfile(path) else 0, os.path.getmtime(path)))
            if depth != '0':
                for name in sorted(os.listdir(path)):
                    full = os.path.join(path, name)
                    entries.append((self.path.rstrip('/') + '/' + urllib.parse.quote(name),
                                    os.path.getsize(full), os.path.getmtime(full)))
        elif os.path.isfile(path):
            entries.append((self.path, os.path.getsize(path), os.path.getmtime(path)))
        else:
            self._send(404)
            return
        parts = ['<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">']
        for href, size, mtime in entries:
            parts.append('<D:response><D:href>%s</D:href><D:propstat><D:prop>'
                         '<D:getcontentlength>%d</D:getcontentlength>'
                         '<D:getlastmodified>%s</D:getlastmodified>'
                         '</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>'
                         % (href, size, email.utils.formatdate(mtime, usegmt=True)))
        parts.append('</D:multistatus>')
        self._send(207, ''.join(parts).encode('utf-8'), 'application/xml; charset=utf-8')


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


if __name__ == '__main__':
    os.makedirs(ROOT, exist_ok=True)
    print('dav test server on', PORT, 'root', ROOT, flush=True)
    Server(('127.0.0.1', PORT), Handler).serve_forever()
