package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/davrv93/jmd/lms/api/internal/store"
)

//go:embed cosmosweb/*
var cosmosFiles embed.FS
var cosmosLimits = newLimiter(12, time.Minute)
var cosmosDigits = regexp.MustCompile(`[^0-9]`)

const cosmosRevealDelay = 1200

func (s *Server) cosmosRoutes(mux *http.ServeMux) {
	web, _ := fs.Sub(cosmosFiles, "cosmosweb")
	mux.Handle("GET /sorteo-cosmos/", http.StripPrefix("/sorteo-cosmos/", http.FileServer(http.FS(web))))
	mux.HandleFunc("GET /api/v1/cosmos", s.cosmosPublic)
	mux.HandleFunc("POST /api/v1/cosmos/participar", s.cosmosRegister)
	mux.HandleFunc("GET /api/v1/cosmos/admin", s.cosmosAdmin)
	mux.HandleFunc("POST /api/v1/cosmos/sortear", s.cosmosStart)
}
func cosmosHeaders(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
}
func (s *Server) cosmosPublic(w http.ResponseWriter, r *http.Request) {
	cosmosHeaders(w)
	entries, state, err := s.DB.CosmosRead(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	for i := range entries {
		entries[i].Phone = ""
		entries[i].Opinion = ""
		entries[i].Suggestion = ""
	}
	phase := "open"
	if state.Started > 0 {
		phase = "drawing"
		if time.Now().UnixMilli() >= state.Started+cosmosRevealDelay {
			phase = "finished"
		} else {
			state.Winners = []store.CosmosEntry{}
		}
	}
	writeJSON(w, 200, map[string]any{"entries": entries, "draw": state, "phase": phase, "server_time": time.Now().UnixMilli(), "reveal_delay_ms": cosmosRevealDelay})
}
func (s *Server) cosmosRegister(w http.ResponseWriter, r *http.Request) {
	cosmosHeaders(w)
	if !cosmosLimits.allow("entry:" + clientIP(r)) {
		writeErr(w, 429, "rate_limit", "Espera un minuto antes de volver a intentar.")
		return
	}
	var in struct {
		Name       string `json:"name"`
		Phone      string `json:"phone"`
		Opinion    string `json:"opinion"`
		Suggestion string `json:"suggestion"`
		Consent    bool   `json:"consent"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8192)
	if json.NewDecoder(r.Body).Decode(&in) != nil {
		writeErr(w, 400, "invalid", "Revisa los datos del formulario.")
		return
	}
	in.Name = strings.Join(strings.Fields(in.Name), " ")
	in.Phone = cosmosDigits.ReplaceAllString(in.Phone, "")
	in.Opinion = strings.TrimSpace(in.Opinion)
	in.Suggestion = strings.TrimSpace(in.Suggestion)
	if len(in.Phone) == 9 && strings.HasPrefix(in.Phone, "9") {
		in.Phone = "51" + in.Phone
	}
	if !in.Consent || utf8.RuneCountInString(in.Name) < 2 || utf8.RuneCountInString(in.Name) > 70 || len(in.Phone) < 10 || len(in.Phone) > 15 || strings.HasPrefix(in.Phone, "0") || utf8.RuneCountInString(in.Opinion) < 3 || utf8.RuneCountInString(in.Suggestion) < 3 || utf8.RuneCountInString(in.Opinion) > 1000 || utf8.RuneCountInString(in.Suggestion) > 1000 {
		writeErr(w, 400, "invalid", "Escribe tu nombre, teléfono con país, opinión y sugerencia; acepta el uso de tus datos.")
		return
	}
	err := s.DB.CosmosRegister(r.Context(), store.CosmosEntry{Name: in.Name, Phone: in.Phone, Opinion: in.Opinion, Suggestion: in.Suggestion})
	if errors.Is(err, store.ErrCosmosClosed) || errors.Is(err, store.ErrCosmosDuplicate) {
		writeErr(w, 409, "closed_or_duplicate", err.Error())
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 201, map[string]bool{"ok": true})
}
func cosmosAuthorized(w http.ResponseWriter, r *http.Request) bool {
	cosmosHeaders(w)
	if !cosmosLimits.allow("admin:" + clientIP(r)) {
		writeErr(w, 429, "rate_limit", "Espera un minuto para volver a entrar.")
		return false
	}
	key := os.Getenv("LMS_COSMOS_ADMIN_KEY")
	if len(key) < 16 {
		writeErr(w, 503, "unconfigured", "El acceso del organizador todavía no está configurado.")
		return false
	}
	supplied := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	a, b := sha256.Sum256([]byte(key)), sha256.Sum256([]byte(supplied))
	if subtle.ConstantTimeCompare(a[:], b[:]) != 1 {
		writeErr(w, 401, "unauthorized", "La clave no es correcta.")
		return false
	}
	return true
}
func (s *Server) cosmosAdmin(w http.ResponseWriter, r *http.Request) {
	if !cosmosAuthorized(w, r) {
		return
	}
	entries, state, err := s.DB.CosmosRead(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	state.Winners = nil
	writeJSON(w, 200, map[string]any{"entries": entries, "started": state.Started})
}
func (s *Server) cosmosStart(w http.ResponseWriter, r *http.Request) {
	if !cosmosAuthorized(w, r) {
		return
	}
	var in struct {
		Confirm bool `json:"confirm"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2048)
	if json.NewDecoder(r.Body).Decode(&in) != nil || !in.Confirm {
		writeErr(w, 400, "invalid", "Confirma el cierre de inscripciones y los nueve premios.")
		return
	}
	data, err := cosmosFiles.ReadFile("cosmosweb/premios.json")
	if err != nil {
		internal(w, err)
		return
	}
	var awards []struct {
		Label string `json:"label"`
	}
	if err = json.Unmarshal(data, &awards); err != nil {
		internal(w, err)
		return
	}
	prizes := make([]string, len(awards))
	for i, a := range awards {
		prizes[i] = a.Label
	}
	state, err := s.DB.CosmosDraw(r.Context(), prizes)
	if errors.Is(err, store.ErrCosmosClosed) || errors.Is(err, store.ErrCosmosEmpty) {
		writeErr(w, 409, "unavailable", err.Error())
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	state.Winners = nil
	writeJSON(w, 200, state)
}
