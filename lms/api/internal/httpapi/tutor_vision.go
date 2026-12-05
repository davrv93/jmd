package httpapi

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/jpeg"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	xdraw "golang.org/x/image/draw"
)

// Visión de Mime: cuando el OCR no deja nada que buscar —una foto de la pantalla tomada con el celular,
// un diagrama, una interfaz sin letras—, la captura se le pasa a un modelo de visión propio:
// Qwen2.5-VL-3B servido por llama.cpp en el contenedor «vision» (perfil «vision» del compose).
//
// El modelo devuelve JSON con esquema obligatorio (gramática de llama.cpp): «texto», las líneas que lee,
// y «que_es», qué muestra la imagen. En el curso SOLO se busca con «texto». La descripción en prosa
// («la imagen muestra un robot…») chocaba con temas reales del curso (imágenes con FLUX, voz a texto,
// chat de WhatsApp) y hacía que un perro o una receta «estuvieran en el curso». Sin texto, Mime dice lo
// que ve y pide la pregunta.
//
// Medido el 05-12-2026 en una Mac con 2 hilos: 6–20 s por imagen de 640 px. En 480 px ya lee mal los
// errores. SmolVLM-500M se descartó: responde una palabra y no lee fotos. La imagen no se guarda.

const (
	visionMinOCR  = 20               // con menos runas legibles por OCR, se mira la imagen
	visionLado    = 640              // lado mayor de la imagen que se manda al modelo
	visionPorDia  = 15               // imágenes por alumno y día
	visionPlazo   = 90 * time.Second // tope de una llamada (en CPU, la primera tras arrancar carga el modelo)
	visionEspera  = 3 * time.Second  // si el modelo está ocupado más que esto, se sigue sin visión
	visionLineas  = 25               // líneas de texto como máximo
	visionMaxRuna = 160              // runas por línea y para «que_es»
)

const promptVision = "Un alumno de programación le manda esta imagen a su tutora. En «texto», pon cada línea de texto que se lee en la imagen, " +
	"tal como aparece (errores, comandos, títulos, botones); lista vacía si no hay texto. En «que_es», di en pocas palabras qué muestra."

var esquemaVision = map[string]any{
	"type": "object",
	"properties": map[string]any{
		"texto":  map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "maxItems": visionLineas},
		"que_es": map[string]any{"type": "string"},
	},
	"required": []string{"texto", "que_es"},
}

// Vision es lo que el modelo ve en una captura.
type Vision struct {
	Texto []string // líneas legibles, sin vacías
	QueEs string   // qué muestra, en pocas palabras
}

var (
	semVision   = make(chan struct{}, 1) // el modelo atiende de a una imagen: en CPU no gana nada en paralelo
	visionUsoMu sync.Mutex
	visionUso   = map[string]*cwContador{}
)

func visionPermitido(sub string) bool {
	visionUsoMu.Lock()
	defer visionUsoMu.Unlock()
	hoy := cwHoy()
	c := visionUso[sub]
	if c == nil || c.dia != hoy {
		c = &cwContador{dia: hoy}
		visionUso[sub] = c
	}
	if c.pet >= visionPorDia {
		return false
	}
	c.pet++
	return true
}

// tutorMirar devuelve lo que el modelo de visión ve en la captura (nil si no hay visión, está ocupado,
// se llegó al tope del alumno o falló). Nunca espera más de visionEspera por su turno.
func (s *Server) tutorMirar(ctx context.Context, p *Principal, jpg []byte) *Vision {
	if s.VisionURL == "" {
		return nil
	}
	select {
	case semVision <- struct{}{}:
		defer func() { <-semVision }()
	case <-time.After(visionEspera):
		slog.Info("tutor: visión ocupada, sigo sin ella")
		return nil
	case <-ctx.Done():
		return nil
	}
	if !visionPermitido(p.ID) {
		slog.Info("tutor: tope diario de visión", "por_dia", visionPorDia)
		return nil
	}
	ini := time.Now()
	v, err := mirarImagen(ctx, s.VisionURL, jpg)
	if err != nil {
		slog.Warn("tutor: visión falló", "err", err, "ms", time.Since(ini).Milliseconds())
		return nil
	}
	slog.Info("tutor: visión", "lineas", len(v.Texto), "ms", time.Since(ini).Milliseconds())
	return v
}

// mirarImagen reduce la imagen a visionLado y la manda a un llama-server (API compatible con OpenAI).
func mirarImagen(ctx context.Context, base string, jpg []byte) (*Vision, error) {
	img, err := jpeg.Decode(bytes.NewReader(jpg))
	if err != nil {
		return nil, err
	}
	if b := img.Bounds(); b.Dx() > visionLado || b.Dy() > visionLado {
		nw, nh := visionLado, b.Dy()*visionLado/b.Dx()
		if b.Dy() > b.Dx() {
			nw, nh = b.Dx()*visionLado/b.Dy(), visionLado
		}
		red := image.NewRGBA(image.Rect(0, 0, max(nw, 1), max(nh, 1)))
		xdraw.ApproxBiLinear.Scale(red, red.Bounds(), img, b, xdraw.Src, nil)
		img = red
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		return nil, err
	}
	cuerpo, _ := json.Marshal(map[string]any{
		"messages": []map[string]any{{
			"role": "user",
			"content": []map[string]any{
				{"type": "image_url", "image_url": map[string]string{"url": "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())}},
				{"type": "text", "text": promptVision},
			},
		}},
		"max_tokens":      400,
		"temperature":     0,
		"repeat_penalty":  1.1, // sin esto, a veces repite una línea hasta el tope
		"response_format": map[string]any{"type": "json_schema", "json_schema": map[string]any{"name": "captura", "schema": esquemaVision}},
		"stream":          false,
	})
	ctx, cancel := context.WithTimeout(ctx, visionPlazo)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/v1/chat/completions", bytes.NewReader(cuerpo))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	datos, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("vision: HTTP " + resp.Status)
	}
	var out struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(datos, &out); err != nil || len(out.Choices) == 0 {
		return nil, errors.New("vision: respuesta ilegible")
	}
	return leerVision(out.Choices[0].Message.Content)
}

// leerVision interpreta el JSON del modelo: líneas sin vacías ni repetidas, cada una recortada.
func leerVision(contenido string) (*Vision, error) {
	var crudo struct {
		Texto []string `json:"texto"`
		QueEs string   `json:"que_es"`
	}
	if err := json.Unmarshal([]byte(strings.TrimSpace(contenido)), &crudo); err != nil {
		return nil, errors.New("vision: el modelo no devolvió JSON")
	}
	v := &Vision{QueEs: recortarRunas(strings.TrimSpace(crudo.QueEs), visionMaxRuna)}
	vistas := map[string]bool{}
	for _, l := range crudo.Texto {
		l = strings.TrimSpace(l)
		if l == "" || vistas[l] {
			continue
		}
		vistas[l] = true
		v.Texto = append(v.Texto, recortarRunas(l, visionMaxRuna))
		if len(v.Texto) == visionLineas {
			break
		}
	}
	if len(v.Texto) == 0 && v.QueEs == "" {
		return nil, errors.New("vision: respuesta vacía")
	}
	return v, nil
}

// Mostrar es lo que se le enseña al alumno como «Lo que vi en tu imagen».
func (v *Vision) Mostrar() string {
	t := strings.Join(v.Texto, "\n")
	if v.QueEs != "" {
		if t != "" {
			t += "\n\n"
		}
		t += "(" + v.QueEs + ")"
	}
	return t
}
