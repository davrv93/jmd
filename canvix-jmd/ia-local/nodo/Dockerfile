# ia-local (respaldo en Node) para linux/amd64. NO se construye todavía para producción (etapa 4).
# Contexto de construcción = la carpeta canvix-jmd (necesita ia-navegador/nucleo.mjs, que comparte con el navegador):
#   docker build --platform linux/amd64 -f ia-local/nodo/Dockerfile -t canvix-ia:prueba .
# Los modelos NO se bajan aquí: se copian de ia-local/modelos/ tras verificar sus sumas (ver API.md, «Modelos»).
#   u2netp.onnx                    md5 8e83ca70e441ab06c318d82300c84806 (release v0.0.0 de rembg)
#   isnet-general-use-int8.onnx    lo genera ia-local/herramientas/cuantizar.py desde isnet-general-use.onnx
#                                  (md5 fc16ebd8b0c10d971d3513d564d01e29)
FROM --platform=linux/amd64 node:22-slim AS deps
WORKDIR /app/ia-local/nodo
COPY ia-local/nodo/package.json ia-local/nodo/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
 # solo el binario de linux-x64 de onnxruntime (los de darwin/win32 pesan ~230 MB y aquí no sirven)
 && rm -rf node_modules/onnxruntime-node/bin/napi-v*/darwin node_modules/onnxruntime-node/bin/napi-v*/win32 \
           node_modules/onnxruntime-node/bin/napi-v*/linux/arm64 \
 && rm -rf /root/.npm

FROM --platform=linux/amd64 node:22-slim
ENV NODE_ENV=production HOST=0.0.0.0 PUERTO=8770 MODELOS_DIR=/modelos HILOS=2 \
    MAX_PENDIENTES=6 TIMEOUT_S=60 DESCARGAR_INACTIVO_S=900
WORKDIR /app
COPY --from=deps /app/ia-local/nodo/node_modules ./ia-local/nodo/node_modules
COPY ia-local/nodo/package.json ia-local/nodo/servidor.mjs ./ia-local/nodo/
COPY ia-navegador/nucleo.mjs ./ia-navegador/nucleo.mjs
COPY --chmod=0644 ia-local/modelos/models/u2netp/u2netp.onnx /modelos/u2netp/u2netp.onnx
COPY --chmod=0644 ia-local/modelos/models/isnet-general-use-int8/isnet-general-use-int8.onnx /modelos/isnet-general-use-int8/isnet-general-use-int8.onnx
USER node
EXPOSE 8770
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8770/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# Ejecutar con tope de RAM y CPU, por ejemplo:
#   docker run -d --name canvix-ia --memory 700m --memory-swap 800m --cpus 1 --read-only --tmpfs /tmp \
#     --network canvix_web canvix-ia:prueba
CMD ["node", "ia-local/nodo/servidor.mjs"]
