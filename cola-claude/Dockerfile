# Cola de Claude · instrucciones remotas del simulador claude-web. Node sin dependencias; datos en /datos (volumen).
FROM node:22-alpine
WORKDIR /app
COPY servidor.mjs anthropic.mjs ./
USER 65534:65534
ENV PORT=18832 COLA_DATOS=/datos NODE_ENV=production
EXPOSE 18832
CMD ["node", "servidor.mjs"]
