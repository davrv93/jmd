# Backlot Local for students (jmd-learn.online/backlot-local/). Build context: ./contexto made by construir.sh
# (code) + modelos.sh (voices and E5, checked by SHA-256). No heredocs: it also builds with the classic builder,
# which accepts --cpu-quota/--memory (desplegar.sh builds on the server capped at 1 CPU).
# HyperFrames 0.9.72 needs Node >= 22: it is installed in the node stage and only node + its modules are copied.
FROM node:22-bookworm-slim AS hf
LABEL backlot-alumno-etapa=hf
RUN npm install --prefix /opt/hf --omit=dev --no-audit --no-fund hyperframes@0.9.72 \
 && npm cache clean --force

FROM python:3.12-slim-bookworm
ARG VERSION=dev
ENV DEBIAN_FRONTEND=noninteractive
# chromium: the browser HyperFrames renders with (software GL, no GPU on the server). ffmpeg: audio, MP4, thumbnails.
# apt over HTTPS: on plain HTTP some packages arrived altered on the way (Hash Sum mismatch, 22-11-2026).
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
 && apt-get -o Acquire::Retries=5 update \
 && apt-get -o Acquire::Retries=5 install -y --no-install-recommends chromium ffmpeg fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/* /usr/share/doc /usr/share/man
COPY --from=hf /usr/local/bin/node /usr/local/bin/node
COPY --from=hf /opt/hf /opt/hf
RUN pip install --no-cache-dir \
      fastapi==0.162.0 starlette==1.7.0 uvicorn==0.54.0 numpy==2.2.6 pillow==12.3.0 qrcode==8.2 \
      jsonschema==4.26.0 PyYAML==6.0.3 onnxruntime==1.23.2 tokenizers==0.23.3 piper-tts==1.8.0 \
 && useradd --uid 10001 --create-home --shell /usr/sbin/nologin backlot \
 && mkdir -p /datos && chown backlot /datos
# The renderer: HyperFrames' own chrome-headless-shell (Debian's chromium hung waiting for frames, 22-11-2026).
# The chromium package above stays only for the shared libraries the headless shell needs.
RUN HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1 HYPERFRAMES_CACHE_DIR=/opt/hf-navegador \
      /opt/hf/node_modules/.bin/hyperframes browser ensure >/dev/null \
 && ln -s "$(HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_CACHE_DIR=/opt/hf-navegador /opt/hf/node_modules/.bin/hyperframes browser path | tail -1)" \
      /opt/chrome-headless-shell \
 && test -x /opt/chrome-headless-shell && chmod -R a+rX /opt/hf-navegador
COPY opt/piper /opt/piper
COPY opt/modelos /opt/modelos
# httpx: backlot/local/ia_guion.py imports it when the service starts (DeepSeek with the student's own key) and it was
# not in the pip list above: with today's package index that list installs httpx2 but not httpx (checked 27-11-2026),
# so a clean rebuild would not start. Its own layer, after the heavy ones (pip, browser, voices, model), so the server
# reuses those from the image it already has. The import check fails the build if a module the code needs is missing.
RUN pip install --no-cache-dir httpx==0.28.1 \
 && python -c "import fastapi, uvicorn, numpy, PIL, qrcode, jsonschema, yaml, onnxruntime, tokenizers, piper, httpx"
COPY app /app
WORKDIR /app
ENV PYTHONPATH=/app PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    BACKLOT_MODO=alumno BACKLOT_HOST=127.0.0.1 BACKLOT_PREFIJO=/backlot-local \
    OPENMONTAGE_PROJECTS_DIR=/datos/usuarios BACKLOT_FUENTE_DIR=/app BACKLOT_VERSION=${VERSION} \
    PIPER_MODELS=/opt/piper BACKLOT_MODELOS=/opt/modelos BACKLOT_E5_DESCARGA=0 BACKLOT_E5_HILOS=1 \
    BACKLOT_HF="/opt/hf/node_modules/.bin/hyperframes" \
    BACKLOT_HF_ARGS="--workers 1 --no-browser-gpu --quiet" \
    HYPERFRAMES_BROWSER_PATH=/opt/chrome-headless-shell PRODUCER_HEADLESS_SHELL_PATH=/opt/chrome-headless-shell \
    HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1 DO_NOT_TRACK=1 \
    OMP_NUM_THREADS=1
USER backlot
# No warm-up in the build: the embedding caches are computed on the first request (a few seconds, once).
EXPOSE 18760
CMD ["nice", "-n", "10", "python", "-m", "backlot", "serve", "--port", "18760"]
