package webdist

import (
	"io/fs"
	"os"
	"path/filepath"
)

// Dinamico sirve el front desde una carpeta del disco y, si no tiene un build, desde el incrustado.
//
// La carpeta suele ser un enlace simbólico (/web/actual → releases/<id>). Cada apertura de archivo
// resuelve el enlace de nuevo, así que publicar un front es copiar el build a releases/<id> y mover
// el enlace: sin reiniciar el contenedor ni cortar los LIVE. Mientras el enlace apunte a un build
// sin index.html (o no exista), se usa el front que trae el binario.
//
// Nunca mezcla los dos: si la carpeta está activa, un archivo que falta en ella es un 404, no el
// archivo viejo del binario.
func Dinamico(dir string, respaldo fs.FS) fs.FS {
	if dir == "" {
		return respaldo
	}
	return dinamico{dir: dir, disco: os.DirFS(dir), respaldo: respaldo}
}

type dinamico struct {
	dir      string
	disco    fs.FS
	respaldo fs.FS
}

func (d dinamico) activa() bool {
	_, err := os.Stat(filepath.Join(d.dir, "index.html"))
	return err == nil
}

func (d dinamico) Open(name string) (fs.File, error) {
	if d.activa() {
		return d.disco.Open(name)
	}
	return d.respaldo.Open(name)
}

// Origen dice de dónde sale el front en este momento, para /api/v1/health.
func Origen(f fs.FS) string {
	d, ok := f.(dinamico)
	if !ok {
		return "incrustado"
	}
	if !d.activa() {
		return "incrustado (sin build en " + d.dir + ")"
	}
	if destino, err := filepath.EvalSymlinks(d.dir); err == nil {
		return "disco:" + filepath.Base(destino)
	}
	return "disco"
}
