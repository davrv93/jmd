package httpapi

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	_ "image/png" // registra el decodificador PNG
	"net/http"
	"time"

	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // registra el decodificador WebP
)

// Capturas de los ejercicios: se acepta JPEG, PNG o WebP de hasta 5 MB y se vuelve a codificar como JPEG.
// Al re-codificar desde los píxeles se pierden el EXIF (ubicación, cámara, fecha) y cualquier carga oculta.

const (
	maxFotoBytes   = 5 << 20
	maxFotoPixeles = 16_000_000 // contra imágenes diminutas en bytes pero enormes al abrirlas (un 4K son 8,3 MP)
	maxFotoLado    = 8000       // lado máximo que se acepta abrir
	ladoMaxFoto    = 2000       // se reduce lo que pase de aquí: la captura es para leerla, no para imprimirla
	// fotosSimultaneas: cuántas fotos se decodifican a la vez en todo el servidor. Una de 16 MP ocupa
	// unos 64 MB (hasta 128 MB un PNG de 16 bits) y el LMS comparte máquina con el LIVE.
	fotosSimultaneas = 2
)

var (
	semFotos   = make(chan struct{}, fotosSimultaneas)
	esperaFoto = 10 * time.Second // lo que espera un cupo antes de pedir que reintente
)

type fotoError struct {
	status int
	code   string
	msg    string
}

func (e *fotoError) Error() string { return e.msg }

// procesarFoto valida el tipo real (por los primeros bytes, no por el nombre ni el Content-Type que dice el
// cliente), decodifica, corrige la orientación EXIF, aplana la transparencia sobre blanco, reduce si hace
// falta y devuelve un JPEG limpio.
func procesarFoto(datos []byte) ([]byte, *fotoError) {
	if len(datos) == 0 {
		return nil, &fotoError{400, "foto_invalida", "la foto está vacía"}
	}
	if len(datos) > maxFotoBytes {
		return nil, &fotoError{413, "too_large", "la foto pesa más de 5 MB"}
	}
	tipo := http.DetectContentType(datos)
	if tipo != "image/jpeg" && tipo != "image/png" && tipo != "image/webp" {
		return nil, &fotoError{415, "foto_invalida", "la captura debe ser una imagen JPEG, PNG o WebP"}
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(datos))
	if err != nil {
		return nil, &fotoError{400, "foto_invalida", "no se pudo leer la imagen"}
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > maxFotoLado || cfg.Height > maxFotoLado || cfg.Width*cfg.Height > maxFotoPixeles {
		return nil, &fotoError{400, "foto_invalida", "la imagen es demasiado grande (máximo 16 megapíxeles y 8000 px por lado)"}
	}
	// Cupo global: si hay otras fotos en proceso, espera un poco y, si no se libera, pide reintentar.
	select {
	case semFotos <- struct{}{}:
		defer func() { <-semFotos }()
	case <-time.After(esperaFoto):
		return nil, &fotoError{503, "ocupado", "el servidor está procesando otras capturas; vuelve a intentarlo en unos segundos"}
	}
	img, _, err := image.Decode(bytes.NewReader(datos))
	if err != nil {
		return nil, &fotoError{400, "foto_invalida", "no se pudo leer la imagen"}
	}
	b := img.Bounds()
	if b.Dx() > ladoMaxFoto || b.Dy() > ladoMaxFoto {
		nw, nh := ladoMaxFoto, b.Dy()*ladoMaxFoto/b.Dx()
		if b.Dy() > b.Dx() {
			nw, nh = b.Dx()*ladoMaxFoto/b.Dy(), ladoMaxFoto
		}
		if nw < 1 {
			nw = 1
		}
		if nh < 1 {
			nh = 1
		}
		red := image.NewRGBA(image.Rect(0, 0, nw, nh))
		xdraw.ApproxBiLinear.Scale(red, red.Bounds(), img, b, xdraw.Src, nil)
		img = red
	}
	// La orientación se aplica con la imagen ya reducida: girar 16 MP píxel a píxel costaba segundos de CPU.
	if tipo == "image/jpeg" {
		img = orientar(img, orientacionEXIF(datos))
	}
	// Sobre blanco: un PNG con transparencia quedaría negro en JPEG.
	plano := image.NewRGBA(image.Rect(0, 0, img.Bounds().Dx(), img.Bounds().Dy()))
	draw.Draw(plano, plano.Bounds(), &image.Uniform{C: color.White}, image.Point{}, draw.Src)
	draw.Draw(plano, plano.Bounds(), img, img.Bounds().Min, draw.Over)
	var out bytes.Buffer
	if err := jpeg.Encode(&out, plano, &jpeg.Options{Quality: 85}); err != nil {
		return nil, &fotoError{500, "internal", fmt.Sprint("no se pudo guardar la imagen: ", err)}
	}
	return out.Bytes(), nil
}

// orientacionEXIF lee la etiqueta Orientation (1–8) del primer APP1/Exif de un JPEG; 1 si no hay.
func orientacionEXIF(d []byte) int {
	if len(d) < 4 || d[0] != 0xFF || d[1] != 0xD8 {
		return 1
	}
	i := 2
	for i+4 <= len(d) && d[i] == 0xFF {
		marca := d[i+1]
		if marca == 0xDA || marca == 0xD9 {
			break
		}
		largo := int(binary.BigEndian.Uint16(d[i+2:]))
		if largo < 2 || i+2+largo > len(d) {
			break
		}
		seg := d[i+4 : i+2+largo]
		if marca == 0xE1 && len(seg) > 14 && string(seg[:6]) == "Exif\x00\x00" {
			return orientacionTIFF(seg[6:])
		}
		i += 2 + largo
	}
	return 1
}

func orientacionTIFF(t []byte) int {
	if len(t) < 8 {
		return 1
	}
	var bo binary.ByteOrder
	switch string(t[:2]) {
	case "II":
		bo = binary.LittleEndian
	case "MM":
		bo = binary.BigEndian
	default:
		return 1
	}
	ifd := int(bo.Uint32(t[4:]))
	if ifd < 8 || ifd+2 > len(t) {
		return 1
	}
	n := int(bo.Uint16(t[ifd:]))
	for k := 0; k < n; k++ {
		e := ifd + 2 + k*12
		if e+12 > len(t) {
			return 1
		}
		if bo.Uint16(t[e:]) == 0x0112 {
			if v := int(bo.Uint16(t[e+8:])); v >= 1 && v <= 8 {
				return v
			}
			return 1
		}
	}
	return 1
}

// orientar aplica la orientación EXIF (1 = tal cual) y devuelve la imagen derecha.
func orientar(src image.Image, o int) image.Image {
	if o <= 1 || o > 8 {
		return src
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	dw, dh := w, h
	if o >= 5 {
		dw, dh = h, w
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var nx, ny int
			switch o {
			case 2:
				nx, ny = w-1-x, y
			case 3:
				nx, ny = w-1-x, h-1-y
			case 4:
				nx, ny = x, h-1-y
			case 5:
				nx, ny = y, x
			case 6:
				nx, ny = h-1-y, x
			case 7:
				nx, ny = h-1-y, w-1-x
			case 8:
				nx, ny = y, w-1-x
			}
			dst.Set(nx, ny, src.At(b.Min.X+x, b.Min.Y+y))
		}
	}
	return dst
}
