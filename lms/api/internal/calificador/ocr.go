package calificador

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/content"
	"golang.org/x/image/draw"
)

// ErrSinOCR indica que el servidor no tiene OCR: la captura queda para revisión del instructor.
var ErrSinOCR = errors.New("el servidor no tiene OCR (tesseract)")

// OCR lee el texto de una imagen (JPEG).
type OCR interface {
	Leer(ctx context.Context, jpg []byte) (string, error)
}

// TiempoOCR es el tope de una lectura completa.
const TiempoOCR = 20 * time.Second

// Tesseract lee con el binario `tesseract` (CPU). Sin él, NuevoTesseract devuelve nil.
type Tesseract struct {
	bin    string
	tmpDir string
	once   sync.Once
	lang   string
}

// NuevoTesseract busca tesseract en el PATH. tmpDir es una carpeta escribible (dentro de LMS_DATA_DIR: el
// contenedor corre sin root y /tmp puede no serlo); se crea si falta. Devuelve nil si no hay tesseract.
func NuevoTesseract(tmpDir string) *Tesseract {
	bin, err := exec.LookPath("tesseract")
	if err != nil {
		return nil
	}
	return &Tesseract{bin: bin, tmpDir: tmpDir}
}

// Idioma elige spa+eng si el paquete del idioma está instalado, o lo que haya (eng).
func (t *Tesseract) Idioma() string {
	t.once.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		out, _ := exec.CommandContext(ctx, t.bin, "--list-langs").Output()
		t.lang = elegirIdioma(string(out))
	})
	return t.lang
}

// elegirIdioma recibe la salida de `tesseract --list-langs`.
func elegirIdioma(salida string) string {
	hay := map[string]bool{}
	for _, l := range strings.Fields(salida) {
		hay[l] = true
	}
	switch {
	case hay["spa"] && hay["eng"]:
		return "spa+eng"
	case hay["eng"]:
		return "eng"
	case hay["spa"]:
		return "spa"
	}
	return ""
}

// Leer preprocesa la imagen (gris, invertida si es oscura, a ~1600 px de ancho), la guarda en tmpDir y corre
// tesseract con --psm 6 (bloque de texto) y --psm 11 (texto disperso, típico de interfaces), todo dentro de
// TiempoOCR. El texto de ambas pasadas se junta.
func (t *Tesseract) Leer(ctx context.Context, jpg []byte) (string, error) {
	lang := t.Idioma()
	if lang == "" {
		return "", ErrSinOCR
	}
	img, err := jpeg.Decode(bytes.NewReader(jpg))
	if err != nil {
		return "", fmt.Errorf("imagen ilegible: %w", err)
	}
	if err := os.MkdirAll(t.tmpDir, 0o700); err != nil {
		return "", err
	}
	f, err := os.CreateTemp(t.tmpDir, "ocr-*.png")
	if err != nil {
		return "", err
	}
	defer os.Remove(f.Name())
	if err := png.Encode(f, PrepararParaOCR(img)); err != nil {
		f.Close()
		return "", err
	}
	if err := f.Close(); err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, TiempoOCR)
	defer cancel()
	var partes []string
	for i, psm := range []string{"6", "11"} {
		if i > 0 {
			if dl, ok := ctx.Deadline(); ok && time.Until(dl) < 4*time.Second {
				break
			}
		}
		cmd := exec.CommandContext(ctx, t.bin, f.Name(), "stdout", "-l", lang, "--psm", psm)
		cmd.Env = append(os.Environ(), "OMP_THREAD_LIMIT=1")
		out, err := cmd.Output()
		if err != nil {
			if i == 0 {
				return "", fmt.Errorf("tesseract: %w", err)
			}
			break
		}
		partes = append(partes, string(out))
	}
	return strings.Join(partes, "\n"), nil
}

// PrepararParaOCR deja la imagen en gris, con el texto oscuro sobre fondo claro (se invierte si la
// interfaz es oscura) y del orden de 1600 px de ancho: tesseract falla con letra muy chica o muy grande.
func PrepararParaOCR(src image.Image) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w == 0 || h == 0 {
		return src
	}
	// Ancho objetivo: 1600 (reduce las grandes y amplía las chicas, hasta el doble).
	nw := 1600
	if w < 800 {
		nw = w * 2
	}
	nh := h * nw / w
	if nh < 1 {
		nh = 1
	}
	gris := image.NewGray(image.Rect(0, 0, nw, nh))
	draw.CatmullRom.Scale(gris, gris.Bounds(), src, b, draw.Src, nil)
	var suma uint64
	for _, p := range gris.Pix {
		suma += uint64(p)
	}
	if suma/uint64(len(gris.Pix)) < 128 {
		for i, p := range gris.Pix {
			gris.Pix[i] = 255 - p
		}
	}
	return gris
}

// reglasOCR cuenta lo que cumple el texto leído: cada «must», un punto por el grupo «any» y uno por «forbid».
// Devuelve fracción 0..1, frases de retroalimentación y si faltó algo.
func reglasOCR(r *content.OCRRule, leido string) (frac float64, fb []string) {
	if r.Vacia() {
		return 1, nil
	}
	t := plegarOCR(leido)
	// El «#» de «#KI-…» el OCR casi nunca lo lee: el término se escribe como se ve en pantalla y se compara sin él.
	hay := func(term string) bool { return strings.Contains(t, plegarOCR(strings.ReplaceAll(term, "#", ""))) }
	var total, ok float64
	for _, m := range r.Must {
		total++
		if hay(m) {
			ok++
		} else {
			fb = append(fb, fmt.Sprintf("No se lee «%s» en la captura.", m))
		}
	}
	if len(r.Any) > 0 {
		total++
		algun := false
		for _, a := range r.Any {
			if hay(a) {
				algun = true
				break
			}
		}
		if algun {
			ok++
		} else {
			fb = append(fb, fmt.Sprintf("No se lee ninguno de estos textos en la captura: %s.", comillas(r.Any)))
		}
	}
	if len(r.Forbid) > 0 {
		total++
		limpio := true
		for _, f := range r.Forbid {
			if hay(f) {
				limpio = false
				fb = append(fb, fmt.Sprintf("La captura muestra «%s», que no debería aparecer.", f))
			}
		}
		if limpio {
			ok++
		}
	}
	return ok / total, fb
}

func comillas(xs []string) string {
	var out []string
	for _, x := range xs {
		out = append(out, "«"+x+"»")
	}
	return strings.Join(out, ", ")
}
