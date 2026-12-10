# Cola de voz · Taller de clonación de voz. Node sin dependencias; los datos viven en /datos (volumen).
FROM node:22-alpine
WORKDIR /app
COPY servidor.mjs entrenos.mjs ./
COPY web ./web
USER 65534:65534
ENV PORT=18834 COLA_DATOS=/datos NODE_ENV=production
EXPOSE 18834
CMD ["node", "servidor.mjs"]
