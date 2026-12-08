# Cola de personajes · Taller de personajes S2. Node sin dependencias; los datos viven en /datos (volumen).
FROM node:22-alpine
WORKDIR /app
COPY servidor.mjs ./
COPY web ./web
USER 65534:65534
ENV PORT=18831 COLA_DATOS=/datos NODE_ENV=production
EXPOSE 18831
CMD ["node", "servidor.mjs"]
