"""Loopback SMaLL-100 server using the pinned official tokenizer and CTranslate2."""
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, SimpleQueue

import ctranslate2

runtime = Path(__file__).resolve().parents[3] / '.runtime' / 'small100'
from tokenizer import Small100Tokenizer

workers = int(os.getenv('SMALL100_WORKERS', '4'))
threads = int(os.getenv('SMALL100_THREADS', '2'))
beam = int(os.getenv('SMALL100_BEAM', '5'))
if workers < 1 or threads < 1 or not 1 <= beam <= 5:
    raise ValueError('Expected positive workers/threads and beam in 1..5')
model = f'small100-int8-beam{beam}'
available = SimpleQueue()
for _ in range(workers):
    available.put(Small100Tokenizer.from_pretrained(runtime / 'source', local_files_only=True))
translator = ctranslate2.Translator(str(runtime / 'int8'), device='cpu', compute_type='int8',
                                   inter_threads=workers, intra_threads=threads)


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    disable_nagle_algorithm = True

    def setup(self):
        self.request.settimeout(30)
        super().setup()

    def log_message(self, *_):
        pass

    def respond(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health':
            self.respond(200, dict(ready=True, model=model, beam=beam,
                                  computeType=translator.compute_type, workers=workers, threadsPerWorker=threads))
        else:
            self.respond(404, {'error': 'Not found'})

    def do_POST(self):
        if self.path != '/v1/translate':
            self.respond(404, {'error': 'Not found'})
            return
        content_type = (self.headers.get('Content-Type') or '').split(';', 1)[0].strip().lower()
        if content_type != 'application/json':
            self.close_connection = True
            self.respond(415, {'error': 'Content-Type must be application/json'})
            return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 16 * 1024:
                self.close_connection = True
                raise ValueError('Invalid request body size')
            body = json.loads(self.rfile.read(size))
            text = body['text'].strip()
            target = body.get('target', 'zh')
            if not 1 <= len(text) <= 1200:
                raise ValueError('Expected text of 1–1200 characters')
        except (KeyError, AttributeError, TypeError, ValueError) as error:
            self.respond(400, {'error': str(error)})
            return
        started = time.perf_counter()
        try:
            tokenizer = available.get(timeout=15)
        except Empty:
            self.respond(503, {'error': 'Inference workers busy, please retry'})
            return
        try:
            if target not in tokenizer.lang_code_to_id:
                raise ValueError('Unsupported target language')
            # SMaLL-100 puts the TARGET language on the ENCODER input. It does
            # not use M2M100's source-language prefix / forced target BOS.
            tokenizer.tgt_lang = target
            source_tokens = tokenizer.convert_ids_to_tokens(tokenizer.encode(text))
            if len(source_tokens) > 1024:
                raise ValueError('Input exceeds 1024 tokens')
            hypothesis = translator.translate_batch(
                [source_tokens], beam_size=beam, max_input_length=0,
                max_decoding_length=256, return_end_token=True,
            )[0].hypotheses[0]
            translated = tokenizer.decode(tokenizer.convert_tokens_to_ids(hypothesis), skip_special_tokens=True)
            stopped = bool(hypothesis) and hypothesis[-1] == tokenizer.eos_token
        except ValueError as error:
            self.respond(400, {'error': str(error)})
            return
        finally:
            available.put(tokenizer)
        self.respond(200, dict(
            translation=translated, model=model, target=target,
            finishReason='stop' if stopped else 'length',
            usage={'prompt_tokens': len(source_tokens), 'completion_tokens': len(hypothesis) - int(stopped)},
            timings={'total_ms': round((time.perf_counter() - started) * 1000)},
        ))


with ThreadingHTTPServer(('127.0.0.1', int(os.getenv('PORT', '18096'))), Handler) as http:
    print(f'Listening on {http.server_address}; {translator.compute_type}, beam {beam}, {workers} workers × {threads}', flush=True)
    http.serve_forever()
