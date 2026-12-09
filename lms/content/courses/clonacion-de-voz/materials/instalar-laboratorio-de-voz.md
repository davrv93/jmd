# Instalar el Laboratorio de voz

Sesión 1 · Taller de clonación de voz y texto a voz · JMD Learning

## Ruta recomendada: el instalador

Entra a https://github.com/davrv93/pandora/releases/tag/voz-v1.0.1 y baja el archivo de tu sistema.

| Sistema | Archivo | Cómo abrirlo |
|---|---|---|
| macOS con chip Apple (M1 o posterior) | `laboratorio-voz-1.0.1-mac-arm64.dmg` | Arrastra la app a Aplicaciones. Al abrirla, si sale un aviso, ve a Configuración del Sistema → Privacidad y seguridad → «Abrir igualmente». |
| Windows 10/11 de 64 bits | `laboratorio-voz-1.0.1-windows-x64.exe` | Ábrelo. Si sale «Windows protegió su PC»: «Más información» → «Ejecutar de todos modos». |
| Linux de 64 bits | `laboratorio-voz-1.0.1-linux-x86_64.AppImage` | `chmod +x laboratorio-voz-1.0.1-linux-x86_64.AppImage` y luego `./laboratorio-voz-1.0.1-linux-x86_64.AppImage`. Si pide `libfuse.so.2`: `sudo apt install libfuse2` (Ubuntu 24.04: `libfuse2t64`). |

En una Mac con chip Apple también puedes instalarlo con una sola línea en Terminal, sin avisos:

```sh
curl -fsSL https://raw.githubusercontent.com/davrv93/pandora/main/addons/laboratorio-voz/escritorio/instalar-mac.sh | sh
```

La primera vez la aplicación instala Python, crea su entorno, instala los paquetes de voz (MLX en Mac; PyTorch en Windows y Linux) y luego baja los modelos. Si se corta la conexión, al abrirla otra vez sigue donde quedó.

Necesitas:

- unos 8 GB libres en el disco;
- 8 GB de RAM o más;
- internet la primera vez.

En Windows y Linux, si tienes una tarjeta NVIDIA la aplicación la usa sola. Si no, funciona con el procesador, más lento.

Los datos (Python, paquetes y modelos) quedan en:

- macOS: `~/Library/Application Support/Laboratorio de voz/laboratorio`
- Windows: `%APPDATA%\Laboratorio de voz\laboratorio`
- Linux: `~/.config/Laboratorio de voz/laboratorio`

## Ruta avanzada: desde el código fuente

Úsala solo si el instalador no te funciona. Sigue la documentación del repositorio, en `addons/laboratorio-voz/`. Esta ruta no se probó en la clase.

```sh
git clone https://github.com/davrv93/pandora.git
cd pandora/addons/laboratorio-voz
```

- **Mac con chip Apple:** `./iniciar.sh` crea el entorno, baja los modelos y abre el servidor en http://127.0.0.1:18820.
- **Windows y Linux:**
  1. Crea un entorno de Python 3.10 o posterior.
  2. Instala `torch` y `torchaudio` como indica `requirements-torch.txt`: con GPU NVIDIA usa `--index-url https://download.pytorch.org/whl/cu124`; sin GPU, `--index-url https://download.pytorch.org/whl/cpu`.
  3. Instala `pip install -r requirements-torch.txt`.
  4. Baja los modelos con `python bajar_modelos.py --motor torch`.
  5. Abre el servidor con `python servidor.py` y entra a http://127.0.0.1:18820.
- **Mac con procesador Intel:** no hay instalador. La ruta de PyTorch es la única opción, y PyTorch dejó de publicar versiones nuevas para Mac Intel, así que puede no instalar. Si te pasa, usa otra computadora para el taller.

## Reglas de uso

- Clona solo tu voz, o la de alguien que te dio permiso.
- Tu grabación no se guarda: vive en un archivo temporal mientras se genera el audio.
- Cuando publiques un audio hecho con tu voz clonada, di que es voz sintética.
