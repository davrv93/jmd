---
id: aion1-01
title: "Sesión 1 · Tu IA de programación instalada en tu PC"
starts_at: 2026-12-16T21:00:00-05:00
published: true
objectives:
  - id: aion1-01-o1
    title: Instalar un modelo de IA local en Windows, Mac o Linux, sin GPU y desde 4 GB de RAM
  - id: aion1-01-o2
    title: Usarlo sin internet y sin pagar mensualidad
  - id: aion1-01-o3
    title: Conocer qué puede y qué no puede hacer un modelo pequeño
materials:
  - {id: aion1-01-programa, title: "llama.cpp · programa para Windows, macOS y Linux", kind: link, url: https://github.com/ggml-org/llama.cpp/releases/tag/b13865, objective_ids: [aion1-01-o1]}
  - {id: aion1-01-modelo, title: "Aion 1.0 Instruct · archivo del modelo (1.5 GB)", kind: link, url: https://huggingface.co/mradermacher/Aion-1.0-Instruct-2.3B-GGUF/resolve/main/Aion-1.0-Instruct-2.3B.Q4_K_M.gguf, objective_ids: [aion1-01-o1]}
  - {id: aion1-01-ficha, title: "Aion 1.0 Instruct · ficha de Microsoft", kind: link, url: https://huggingface.co/microsoft/Aion-1.0-Instruct-2.3B, objective_ids: [aion1-01-o3]}
---
## Sesión 1 · Tu IA de programación instalada en tu PC

**Miércoles 16 de diciembre de 2026, 9:00 p. m. – 10:30 p. m. (hora de Lima).** En vivo por Zoom.

- Qué es Microsoft AION y por qué corre en una PC común.
- Instalación paso a paso en Windows, Mac o Linux.
- Primeras preguntas sin internet.

### Instala AION en Windows, macOS o Linux

Necesitas 4 GB de RAM o más, unos 2 GB libres en el disco e internet solo para la descarga. Usamos dos piezas gratuitas: **llama.cpp**, el programa que carga modelos, y **Aion 1.0 Instruct**, el modelo de Microsoft (1.5 GB). Los enlaces están también en los materiales de esta sesión.

Abre la terminal y pega el bloque de tu sistema. Descarga todo en la carpeta `aion` y enciende el modelo.

**Windows (PowerShell)**

```powershell
mkdir aion; cd aion
curl.exe -LO https://github.com/ggml-org/llama.cpp/releases/download/b13865/llama-b13865-bin-win-cpu-x64.zip
Expand-Archive llama-b13865-bin-win-cpu-x64.zip .
curl.exe -L -o aion.gguf https://huggingface.co/mradermacher/Aion-1.0-Instruct-2.3B-GGUF/resolve/main/Aion-1.0-Instruct-2.3B.Q4_K_M.gguf
.\llama-server -m aion.gguf -c 4096 --port 8080 --temp 0
```

**macOS con chip Apple (M1 o posterior)**

```bash
mkdir -p ~/aion && cd ~/aion
curl -L https://github.com/ggml-org/llama.cpp/releases/download/b13865/llama-b13865-bin-macos-arm64.tar.gz | tar xz --strip-components=1
curl -L -o aion.gguf https://huggingface.co/mradermacher/Aion-1.0-Instruct-2.3B-GGUF/resolve/main/Aion-1.0-Instruct-2.3B.Q4_K_M.gguf
./llama-server -m aion.gguf -c 4096 --port 8080 --temp 0
```

**Linux**

```bash
mkdir -p ~/aion && cd ~/aion
curl -L https://github.com/ggml-org/llama.cpp/releases/download/b13865/llama-b13865-bin-ubuntu-x64.tar.gz | tar xz --strip-components=1
curl -L -o aion.gguf https://huggingface.co/mradermacher/Aion-1.0-Instruct-2.3B-GGUF/resolve/main/Aion-1.0-Instruct-2.3B.Q4_K_M.gguf
./llama-server -m aion.gguf -c 4096 --port 8080 --temp 0
```

Si Linux dice que falta `libgomp.so.1` o `libssl.so.3` (Ubuntu, Debian o Mint), ejecuta `sudo apt install libgomp1 libssl3` y repite la última línea.

Cuando diga `listening`, abre `http://127.0.0.1:8080` en tu navegador y conversa con el modelo. Ya puedes apagar el wifi. Para cerrarlo, pulsa Ctrl + C en la terminal; para volver a usarlo, entra a la carpeta `aion` y ejecuta solo la última línea.

Para las Mac con procesador Intel no hay un paquete listo en esa página.

El resto del material se publica antes de la clase.
