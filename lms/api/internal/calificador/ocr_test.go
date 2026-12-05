package calificador

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"testing"

	"github.com/davrv93/jmd/lms/api/internal/content"
	"golang.org/x/image/font"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
)

func capturaConTexto(t *testing.T, lineas []string, fondo, tinta color.Color) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 1100, 90+len(lineas)*60))
	draw.Draw(img, img.Bounds(), &image.Uniform{C: fondo}, image.Point{}, draw.Src)
	ft, err := opentype.Parse(goregular.TTF)
	if err != nil {
		t.Fatal(err)
	}
	face, err := opentype.NewFace(ft, &opentype.FaceOptions{Size: 30, DPI: 72, Hinting: font.HintingFull})
	if err != nil {
		t.Fatal(err)
	}
	d := &font.Drawer{Dst: img, Src: &image.Uniform{C: tinta}, Face: face}
	for i, l := range lineas {
		d.Dot = fixed.P(40, 70+i*60)
		d.DrawString(l)
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// Con tesseract instalado (CI de la imagen Docker, o un Mac con brew) lee una captura clara y una oscura
// y las reglas OCR las aprueban; sin tesseract se salta.
func TestTesseractLeeCapturas(t *testing.T) {
	ts := NuevoTesseract(t.TempDir())
	if ts == nil || ts.Idioma() == "" {
		t.Skip("tesseract no está instalado")
	}
	regla := &content.OCRRule{Must: []string{"#KI-"}, Any: []string{"Kallpi", "Kallpa"}}
	lineas := []string{"Kallpa Ventas - Pedido registrado", "Pedido #KI-261205-4821", "Total: S/ 99.00"}
	casos := map[string][]byte{
		"claro":  capturaConTexto(t, lineas, color.White, color.Black),
		"oscuro": capturaConTexto(t, lineas, color.RGBA{18, 22, 40, 255}, color.RGBA{230, 235, 245, 255}),
	}
	for nombre, jpg := range casos {
		texto, err := ts.Leer(context.Background(), jpg)
		if err != nil {
			t.Fatalf("%s: %v", nombre, err)
		}
		if frac, fb := reglasOCR(regla, texto); frac != 1 {
			t.Errorf("%s: las reglas OCR no pasan (%v) con el texto leído %q", nombre, fb, texto)
		}
	}
}

func TestReglasOCRTolerante(t *testing.T) {
	regla := &content.OCRRule{Must: []string{"#KI-", "DEMO-B01"}, Any: []string{"BOLETA DE VENTA"}, Forbid: []string{"error"}}
	// El OCR cambia I por l, 0 por O, parte palabras y alarga el guion.
	if frac, fb := reglasOCR(regla, "# Kl—2612  DEM0-B01-00000001\nBOLETA  DE  VENTA (DEMOSTRACION)"); frac != 1 {
		t.Errorf("lectura con confusiones típicas: %v %v", frac, fb)
	}
	if frac, fb := reglasOCR(regla, "BOLETA DE VENTA error 500"); frac >= 1 || len(fb) != 3 {
		t.Errorf("faltan dos «must» y sobra un «forbid»: %v %v", frac, fb)
	}
	if frac, _ := reglasOCR(nil, "lo que sea"); frac != 1 {
		t.Error("sin reglas OCR todo vale")
	}
}
