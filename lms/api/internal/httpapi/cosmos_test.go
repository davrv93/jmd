package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/store"
)

func TestCosmosPublicPrivacyAdminAndHiddenDraw(t *testing.T) {
	db, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := &Server{DB: db}
	mux := http.NewServeMux()
	s.cosmosRoutes(mux)
	cosmosLimits = newLimiter(100, time.Minute)
	key := "test-key-only-at-least-16-characters"
	t.Setenv("LMS_COSMOS_ADMIN_KEY", key)
	request := func(method, path, body, token string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	for i := 0; i < 9; i++ {
		body := fmt.Sprintf(`{"name":"Persona %d","phone":"9%08d","opinion":"OPINION_PRIVADA","suggestion":"SUGERENCIA_PRIVADA","consent":true}`, i, i)
		w := request("POST", "/api/v1/cosmos/participar", body, "")
		if w.Code != 201 {
			t.Fatalf("register %d: %d %s", i, w.Code, w.Body)
		}
	}
	w := request("POST", "/api/v1/cosmos/participar", `{"name":"Otra","phone":"+51 900 000 000","opinion":"bien","suggestion":"más","consent":true}`, "")
	if w.Code != 409 {
		t.Fatalf("normalization duplicate: %d %s", w.Code, w.Body)
	}
	w = request("GET", "/api/v1/cosmos", "", "")
	if w.Code != 200 {
		t.Fatal(w.Body)
	}
	for _, private := range []string{"phone", "opinion", "suggestion", "OPINION_PRIVADA", "SUGERENCIA_PRIVADA"} {
		if bytes.Contains(w.Body.Bytes(), []byte(private)) {
			t.Fatalf("public data leaked %s", private)
		}
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("public state must not be cached")
	}
	w = request("GET", "/api/v1/cosmos/admin", "", "wrong")
	if w.Code != 401 {
		t.Fatalf("admin wrong key: %d", w.Code)
	}
	w = request("GET", "/api/v1/cosmos/admin", "", key)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "OPINION_PRIVADA") {
		t.Fatalf("admin: %d %s", w.Code, w.Body)
	}
	w = request("POST", "/api/v1/cosmos/sortear", `{"confirm":true}`, "")
	if w.Code != 401 {
		t.Fatalf("anonymous draw: %d", w.Code)
	}
	w = request("POST", "/api/v1/cosmos/sortear", `{"confirm":false}`, key)
	if w.Code != 400 {
		t.Fatalf("unconfirmed: %d", w.Code)
	}
	w = request("POST", "/api/v1/cosmos/sortear", `{"confirm":true}`, key)
	if w.Code != 200 {
		t.Fatalf("draw: %d %s", w.Code, w.Body)
	}
	if strings.Contains(w.Body.String(), "Persona") {
		t.Fatal("draw POST disclosed winners before reveal")
	}
	w = request("GET", "/api/v1/cosmos", "", "")
	var state struct {
		Phase string `json:"phase"`
		Draw  struct {
			Winners []store.CosmosEntry `json:"winners"`
		} `json:"draw"`
	}
	if err = json.Unmarshal(w.Body.Bytes(), &state); err != nil {
		t.Fatal(err)
	}
	if state.Phase != "drawing" || len(state.Draw.Winners) != 0 {
		t.Fatalf("early result: %+v", state)
	}
	w = request("POST", "/api/v1/cosmos/sortear", `{"confirm":true}`, key)
	if w.Code != 409 {
		t.Fatalf("redraw: %d", w.Code)
	}
	w = request("POST", "/api/v1/cosmos/participar", `{"name":"Tarde","phone":"987654321","opinion":"bien","suggestion":"más","consent":true}`, "")
	if w.Code != 409 {
		t.Fatalf("late entry: %d", w.Code)
	}
	// El resultado debe estar disponible pronto, sin los 22 segundos de espera anteriores.
	time.Sleep(1400 * time.Millisecond)
	w = request("GET", "/api/v1/cosmos", "", "")
	if err = json.Unmarshal(w.Body.Bytes(), &state); err != nil {
		t.Fatal(err)
	}
	if state.Phase != "finished" || len(state.Draw.Winners) != 9 {
		t.Fatalf("result not ready after 1.4 seconds: %+v", state)
	}
	seen := map[int64]bool{}
	for _, winner := range state.Draw.Winners {
		if seen[winner.ID] || winner.Prize == "" || winner.Phone != "" || winner.Opinion != "" || winner.Suggestion != "" {
			t.Fatalf("invalid public winner: %+v", winner)
		}
		seen[winner.ID] = true
	}
}
func TestCosmosAssetsAndCatalogPublicProjection(t *testing.T) {
	s := &Server{}
	mux := http.NewServeMux()
	s.cosmosRoutes(mux)
	for _, path := range []string{"/sorteo-cosmos/", "/sorteo-cosmos/cosmos.js", "/sorteo-cosmos/cosmos.css", "/sorteo-cosmos/nebula.webp", "/sorteo-cosmos/inscripcion-qr.svg", "/sorteo-cosmos/premios.json", "/sorteo-cosmos/catalogo.json"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 200 {
			t.Errorf("%s: %d", path, w.Code)
		}
	}
	data, err := cosmosFiles.ReadFile("cosmosweb/catalogo.json")
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"potential_revenue_pen", "estimated_deepseek_cost_pen", "totals", "slots", "hours", "start", "end"} {
		if strings.Contains(string(data), `"`+secret+`"`) {
			t.Fatalf("internal catalog data exposed: %s", secret)
		}
	}
	var awards []any
	data, err = cosmosFiles.ReadFile("cosmosweb/premios.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(data, &awards); err != nil || len(awards) != 9 {
		t.Fatal("expected exactly 9 awards", err)
	}
}
