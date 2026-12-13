package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/davrv93/jmd/lms/api/internal/auth"
	"github.com/davrv93/jmd/lms/api/internal/store"
)

// Pago en línea con Culqi (tarjeta o Yape) en la inscripción por enlace (/inscripcion/<grupo>/).
//
// Panel del instructor (solo admin):
//
//	GET    /api/v1/admin/pagos         llaves (la pública entera, la secreta solo con pista), precios y últimos pagos
//	PUT    /api/v1/admin/pagos         {publica?, secreta?, precios{grupo: soles}}  llave vacía = conservar; se prueban antes
//	DELETE /api/v1/admin/pagos/culqi   quita las llaves (la inscripción vuelve a ser como antes)
//
// Alumno:
//
//	POST /api/v1/inscripcion/{grupo}/pago          {name, email, password, token, auth3ds?, dispositivo?}  cuenta nueva
//	POST /api/v1/inscripcion/{grupo}/pago/unirme   {token, auth3ds?, dispositivo?}  con sesión: suma el grupo pagado
//
// Un grupo cobra cuando tiene precio y hay llaves de Culqi. Si además tiene vacantes gratuitas
// (LMS_INSCRIPCION_CUPOS), cobra solo cuando se acaban. El monto lo pone el servidor, nunca el navegador. Las llaves
// se guardan en la tabla settings (como la clave de DeepSeek del sistema): sin SSH, sin .env y sin reiniciar. La
// secreta nunca vuelve al navegador ni se registra.

const (
	keyPagoCulqiPublica = "pago.culqi.publica"
	keyPagoCulqiSecreta = "pago.culqi.secreta"
	keyPagoPrecios      = "pago.precios"
	keyPagoPor          = "pago.por"
	keyPagoFecha        = "pago.fecha"
	pagoPrecioMin       = 3    // soles: Culqi (y su 3DS) no cobran menos
	pagoPrecioMax       = 5000 // soles
	pagoCulqiTope       = 40 * time.Second
)

// culqiAPI se cambia en las pruebas.
var culqiAPI = "https://api.culqi.com"

var culqiHTTP = &http.Client{Timeout: 30 * time.Second}

// tokenCulqiRe: tkn_test_XXXXXXXXXXXXXXXX (tarjeta) o ype_live_XXXXXXXXXXXXXXXX (Yape).
var tokenCulqiRe = regexp.MustCompile(`^(tkn|ype)_(test|live)_[A-Za-z0-9]{16}$`)

var reLlaveCulqi = regexp.MustCompile(`^(pk|sk)_(test|live)_[A-Za-z0-9]{16,64}$`)

// campos3DS: los únicos parámetros de la autenticación 3DS que se reenvían a Culqi.
var campos3DS = []string{"eci", "xid", "cavv", "protocolVersion", "directoryServerTransactionId"}

type pagoCfg struct {
	Publica, Secreta string
	Precios          map[string]int // grupo → soles
	Por, Fecha       string
}

// listo: hay llaves completas y del mismo entorno.
func (c pagoCfg) listo() bool {
	return c.Publica != "" && c.Secreta != "" && entornoLlave(c.Publica) == entornoLlave(c.Secreta) && entornoLlave(c.Publica) != ""
}

func (c pagoCfg) prueba() bool { return entornoLlave(c.Publica) == "test" }

// entornoLlave: "test", "live" o "" si no es una llave de Culqi.
func entornoLlave(k string) string {
	m := reLlaveCulqi.FindStringSubmatch(k)
	if m == nil {
		return ""
	}
	return m[2]
}

func (s *Server) leerPagoCfg(ctx context.Context) (pagoCfg, error) {
	c := pagoCfg{Precios: map[string]int{}}
	var precios string
	for _, kv := range []struct {
		k string
		v *string
	}{{keyPagoCulqiPublica, &c.Publica}, {keyPagoCulqiSecreta, &c.Secreta}, {keyPagoPrecios, &precios}, {keyPagoPor, &c.Por}, {keyPagoFecha, &c.Fecha}} {
		v, err := s.DB.Setting(ctx, kv.k)
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return c, err
		}
		*kv.v = v
	}
	if precios != "" {
		_ = json.Unmarshal([]byte(precios), &c.Precios)
	}
	return c, nil
}

// cobroDelGrupo: cuánto cobra ese grupo AHORA (soles) y la configuración; 0 si entra gratis (sin precio, sin llaves
// o con vacante gratuita libre).
func (s *Server) cobroDelGrupo(ctx context.Context, g string) (int, pagoCfg, error) {
	c, err := s.leerPagoCfg(ctx)
	if err != nil {
		return 0, c, err
	}
	precio := c.Precios[g]
	if precio <= 0 || !c.listo() {
		return 0, c, nil
	}
	if total, ok := s.CuposGratis[g]; ok {
		n, err := s.ocupados(ctx, g)
		if err != nil {
			return 0, c, err
		}
		if n < total {
			return 0, c, nil
		}
	}
	return precio, c, nil
}

// infoPago: lo que la portada de la inscripción necesita para abrir el checkout (sin nada secreto).
func infoPago(precio int, c pagoCfg) map[string]any {
	return map[string]any{"precio": precio, "moneda": "PEN", "culqi_publica": c.Publica, "prueba": c.prueba()}
}

func errPagoRequerido(w http.ResponseWriter, g string, precio int) {
	writeErr(w, 402, "pago_requerido", fmt.Sprintf("La inscripción al %s cuesta S/ %d: págala con tarjeta o Yape para entrar.", nombreGrupo(g), precio))
}

// --- cobro ----------------------------------------------------------------------------------

var errNecesita3DS = errors.New("necesita 3DS")

// errRechazoCulqi lleva el mensaje para el alumno que da Culqi (tarjeta rechazada, fondos insuficientes…).
type errRechazoCulqi struct{ msg string }

func (e *errRechazoCulqi) Error() string { return e.msg }

type cargoCulqi struct {
	ID           string `json:"id"`
	Amount       int    `json:"amount"`
	CurrencyCode string `json:"currency_code"`
	ActionCode   string `json:"action_code"`
	UserMessage  string `json:"user_message"`
	MerchantMsg  string `json:"merchant_message"`
	Outcome      struct {
		UserMessage string `json:"user_message"`
	} `json:"outcome"`
}

// cobrarCulqi crea el cargo. Devuelve el id (chr_…), errNecesita3DS, un *errRechazoCulqi o un error de red.
func cobrarCulqi(ctx context.Context, secreta string, cuerpo map[string]any, esperado int) (string, error) {
	b, _ := json.Marshal(cuerpo)
	req, _ := http.NewRequestWithContext(ctx, "POST", culqiAPI+"/v2/charges", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+secreta)
	res, err := culqiHTTP.Do(req)
	if err != nil {
		return "", errors.New("culqi no respondió")
	}
	defer res.Body.Close()
	var out cargoCulqi
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<17)).Decode(&out)
	switch {
	case res.StatusCode == 201:
		if !strings.HasPrefix(out.ID, "chr_") || out.Amount != esperado || out.CurrencyCode != "PEN" {
			return "", fmt.Errorf("culqi devolvió un cargo que no cuadra (id %q, monto %d, moneda %q)", out.ID, out.Amount, out.CurrencyCode)
		}
		return out.ID, nil
	case res.StatusCode == 200 && out.ActionCode == "REVIEW":
		return "", errNecesita3DS
	case res.StatusCode >= 400 && res.StatusCode < 500:
		msg := out.UserMessage
		if msg == "" {
			msg = out.Outcome.UserMessage
		}
		if msg == "" {
			msg = "El pago no se aprobó. Revisa los datos o prueba con otro medio de pago."
		}
		slog.Info("culqi rechazó un cargo", "status", res.StatusCode, "motivo", recortarPago(out.MerchantMsg, 160))
		return "", &errRechazoCulqi{msg: msg}
	}
	return "", fmt.Errorf("culqi respondió %d", res.StatusCode)
}

// probarLlaveSecreta pide a Culqi la lista de cargos (1): 200 = la llave sirve.
func probarLlaveSecreta(ctx context.Context, secreta string) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", culqiAPI+"/v2/charges?limit=1", nil)
	req.Header.Set("Authorization", "Bearer "+secreta)
	res, err := culqiHTTP.Do(req)
	if err != nil {
		return errors.New("Culqi no respondió. Prueba otra vez en un momento.")
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 1<<16))
	switch {
	case res.StatusCode == 200:
		return nil
	case res.StatusCode == 401 || res.StatusCode == 403:
		return errors.New("Culqi no aceptó la llave secreta: cópiala de nuevo desde CulqiPanel → Desarrollo → API Keys.")
	}
	return fmt.Errorf("Culqi respondió %d al probar la llave.", res.StatusCode)
}

func recortarPago(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

type entradaPago struct {
	Token       string            `json:"token"`
	Auth3DS     map[string]string `json:"auth3ds"`
	Dispositivo string            `json:"dispositivo"`
}

// cobrarInscripcion reserva el token, cobra y deja el pago anotado. Escribe la respuesta de error (o la de 3DS) y
// devuelve ok=false; con ok=true el cargo quedó hecho y el llamador crea la cuenta o suma el grupo.
func (s *Server) cobrarInscripcion(w http.ResponseWriter, r *http.Request, g string, precio int, c pagoCfg, in entradaPago, nombre, email, userID string) (*store.Pago, bool) {
	if !tokenCulqiRe.MatchString(in.Token) || strings.Contains(in.Token, "_test_") != c.prueba() {
		writeErr(w, 400, "token_invalido", "El pago no llegó bien. Vuelve a intentarlo.")
		return nil, false
	}
	metodo := "tarjeta"
	if strings.HasPrefix(in.Token, "ype_") {
		metodo = "yape"
	}
	p := &store.Pago{Token: in.Token, Grupo: g, Email: email, Nombre: nombre, UserID: userID, Monto: precio * 100, Moneda: "PEN", Metodo: metodo}
	if err := s.DB.ReservarPago(r.Context(), p); err != nil {
		if errors.Is(err, store.ErrPagoRepetido) {
			writeErr(w, 409, "pago_repetido", "Ese pago ya se procesó. Si ya pagaste, entra con tu correo; si no, vuelve a abrir el pago.")
			return nil, false
		}
		internal(w, err)
		return nil, false
	}
	nombres := strings.Fields(nombre)
	antifraude := map[string]any{"first_name": nombres[0], "last_name": strings.Join(nombres[1:], " ")}
	if dv := recortarPago(in.Dispositivo, 80); dv != "" {
		antifraude["device_finger_print_id"] = dv
	}
	cuerpo := map[string]any{
		"amount": p.Monto, "currency_code": "PEN", "email": email, "source_id": in.Token, "capture": true,
		"description":       recortarPago("JMD Learning · "+nombreGrupo(g), 80),
		"antifraud_details": antifraude,
		"metadata":          map[string]string{"grupo": g, "pago": p.ID},
	}
	if len(in.Auth3DS) > 0 {
		a := map[string]string{}
		for _, k := range campos3DS {
			if v := recortarPago(in.Auth3DS[k], 120); v != "" {
				a[k] = v
			}
		}
		cuerpo["authentication_3DS"] = a
	}
	ctx, cancel := context.WithTimeout(r.Context(), pagoCulqiTope)
	defer cancel()
	cargo, err := cobrarCulqi(ctx, c.Secreta, cuerpo, p.Monto)
	var rech *errRechazoCulqi
	switch {
	case err == nil:
		p.Cargo, p.Estado = cargo, "pagado"
		if err := s.DB.CerrarPago(context.WithoutCancel(r.Context()), p.ID, "pagado", cargo, userID, ""); err != nil {
			slog.Error("pago: cobrado pero no se pudo anotar", "pago", p.ID, "cargo", cargo, "err", err)
		}
		slog.Info("pago: cobrado", "grupo", g, "cargo", cargo, "metodo", metodo, "soles", precio)
		return p, true
	case errors.Is(err, errNecesita3DS):
		// El mismo token vuelve con la autenticación del banco: se libera la reserva.
		_ = s.DB.LiberarPago(r.Context(), p.ID)
		writeJSON(w, 200, map[string]any{"necesita_3ds": true, "monto": p.Monto})
	case errors.As(err, &rech):
		_ = s.DB.CerrarPago(r.Context(), p.ID, "rechazado", "", "", rech.msg)
		writeErr(w, 402, "pago_rechazado", rech.msg)
	default:
		// No se sabe si Culqi cobró: queda anotado como error para revisarlo en CulqiPanel.
		_ = s.DB.CerrarPago(context.WithoutCancel(r.Context()), p.ID, "error", "", "", recortarPago(err.Error(), 200))
		slog.Error("pago: Culqi no confirmó el cobro", "pago", p.ID, "grupo", g, "err", err)
		writeErr(w, 502, "pago_sin_confirmar", "No pudimos confirmar tu pago con Culqi. Si ves el cobro en tu banco, escríbenos y lo revisamos; si no, vuelve a intentarlo.")
	}
	return nil, false
}

// --- alumno ---------------------------------------------------------------------------------

// inscribirsePagando: POST /api/v1/inscripcion/{grupo}/pago.
func (s *Server) inscribirsePagando(w http.ResponseWriter, r *http.Request) {
	g, ok := s.grupoAbierto(r)
	if !ok || len(s.cursosDelGrupo(g)) == 0 {
		notFound(w, "la inscripción de ese grupo (está cerrada o no existe)")
		return
	}
	var in struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Password string `json:"password"`
		entradaPago
	}
	if !readJSON(w, r, &in) {
		return
	}
	if !s.login.allow(clientIP(r)) {
		writeErr(w, 429, "rate_limited", "demasiados intentos; espera un minuto")
		return
	}
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	in.Name = strings.Join(strings.Fields(in.Name), " ")
	if msg := validarDatosInscripcion(in.Name, in.Email, in.Password); msg != "" {
		badRequest(w, msg)
		return
	}
	precio, c, err := s.cobroDelGrupo(r.Context(), g)
	if err != nil {
		internal(w, err)
		return
	}
	if precio == 0 {
		writeErr(w, 409, "sin_pago", "Este grupo no cobra la inscripción: inscríbete con el formulario normal.")
		return
	}
	// Antes de cobrar: quien ya tiene cuenta entra y se une (y paga ahí), así nadie paga por una cuenta que no se crea.
	if _, err := s.DB.UserByEmail(r.Context(), in.Email); err == nil {
		writeErr(w, 409, "ya_registrado", "ya hay una cuenta con ese correo: entra con ella y únete al "+nombreGrupo(g))
		return
	} else if !errors.Is(err, store.ErrNotFound) {
		internal(w, err)
		return
	}
	hash, err := auth.HashPassword(in.Password)
	in.Password = ""
	if err != nil {
		internal(w, err)
		return
	}
	pago, ok := s.cobrarInscripcion(w, r, g, precio, c, in.entradaPago, in.Name, in.Email, "")
	if !ok {
		return
	}
	ctx := context.WithoutCancel(r.Context())
	u := &store.User{Email: in.Email, Name: in.Name, PasswordHash: hash, Roles: []string{"student"}, Cohorts: []string{g}}
	if err := s.DB.CreateUser(ctx, u); err != nil {
		_ = s.DB.CerrarPago(ctx, pago.ID, "pagado", pago.Cargo, "", "pagado, falta crear la cuenta: "+recortarPago(err.Error(), 120))
		slog.Error("pago: cobrado y sin cuenta", "pago", pago.ID, "cargo", pago.Cargo, "err", err)
		writeErr(w, 500, "cuenta_no_creada", "Tu pago se aprobó (código "+pago.Cargo+"), pero no pudimos crear tu cuenta. Escríbenos con ese código y te damos acceso.")
		return
	}
	_ = s.DB.CerrarPago(ctx, pago.ID, "pagado", pago.Cargo, u.ID, "")
	tok, err := s.startSession(w, r, u, "web")
	if err != nil {
		internal(w, err)
		return
	}
	cursos := s.slugsDelGrupo(g)
	resp := map[string]any{"token": tok, "user": fromUser(u, "", false), "cursos": cursos, "cargo": pago.Cargo}
	if auto := s.sorteosAutomaticos(ctx, cursos, u.ID, u.Email); auto != nil {
		resp["sorteo"] = auto
	}
	writeJSON(w, 201, resp)
}

// unirsePagando: POST /api/v1/inscripcion/{grupo}/pago/unirme (con sesión).
func (s *Server) unirsePagando(w http.ResponseWriter, r *http.Request, p *Principal) {
	g, ok := s.grupoAbierto(r)
	if !ok || len(s.cursosDelGrupo(g)) == 0 {
		notFound(w, "la inscripción de ese grupo (está cerrada o no existe)")
		return
	}
	if !s.dshOrigenValido(r, p) {
		writeErr(w, 403, "forbidden", "origen no permitido")
		return
	}
	var in entradaPago
	if !readJSON(w, r, &in) {
		return
	}
	if slices.Contains(p.Cohorts, g) {
		writeJSON(w, 200, map[string]any{"grupo": g, "cohorts": p.Cohorts, "cursos": s.slugsDelGrupo(g), "ya_inscrito": true})
		return
	}
	precio, c, err := s.cobroDelGrupo(r.Context(), g)
	if err != nil {
		internal(w, err)
		return
	}
	if precio == 0 {
		writeErr(w, 409, "sin_pago", "Este grupo no cobra la inscripción: pulsa «Unirme».")
		return
	}
	nombre := p.Name
	if len(strings.Fields(nombre)) < 1 {
		nombre = p.Email
	}
	pago, ok := s.cobrarInscripcion(w, r, g, precio, c, in, nombre, p.Email, p.ID)
	if !ok {
		return
	}
	ctx := context.WithoutCancel(r.Context())
	// Entra al grupo; si estaba esperando pago («<grupo>-pago»), deja de estarlo.
	cohorts := []string{}
	for _, x := range p.Cohorts {
		if x != g+"-pago" {
			cohorts = append(cohorts, x)
		}
	}
	cohorts = append(cohorts, g)
	roles := p.Roles
	if len(roles) == 0 {
		roles = []string{"student"}
	}
	if err := s.DB.UpdateUserRoles(ctx, p.ID, roles, cohorts); err != nil {
		_ = s.DB.CerrarPago(ctx, pago.ID, "pagado", pago.Cargo, p.ID, "pagado, falta sumar el grupo: "+recortarPago(err.Error(), 120))
		slog.Error("pago: cobrado y sin grupo", "pago", pago.ID, "cargo", pago.Cargo, "err", err)
		writeErr(w, 500, "grupo_no_sumado", "Tu pago se aprobó (código "+pago.Cargo+"), pero no pudimos sumarte al grupo. Escríbenos con ese código.")
		return
	}
	cursos := s.slugsDelGrupo(g)
	resp := map[string]any{"grupo": g, "cohorts": cohorts, "cursos": cursos, "cargo": pago.Cargo}
	if auto := s.sorteosAutomaticos(ctx, cursos, p.ID, p.Email); auto != nil {
		resp["sorteo"] = auto
	}
	writeJSON(w, 200, resp)
}

// validarDatosInscripcion: lo mismo que pide el formulario gratuito. "" = todo bien.
func validarDatosInscripcion(nombre, email, password string) string {
	switch {
	case len(strings.Fields(nombre)) < 2 || len(nombre) > 80:
		return "escribe tu nombre completo: nombre y apellido"
	case !validEmail(email):
		return "el correo no es válido"
	case len(password) < 8 || len(password) > 128:
		return "la contraseña debe tener al menos 8 caracteres"
	}
	return ""
}

// --- panel del instructor -------------------------------------------------------------------

func (s *Server) vistaPagos(ctx context.Context, c pagoCfg) (map[string]any, error) {
	recientes, err := s.DB.Pagos(ctx, 30)
	if err != nil {
		return nil, err
	}
	abiertos := slices.Clone(s.Inscripcion)
	sort.Strings(abiertos)
	grupos := []map[string]any{}
	for _, g := range abiertos {
		cursos := []string{}
		for _, cu := range s.cursosDelGrupo(g) {
			cursos = append(cursos, cu.Title)
		}
		item := map[string]any{"id": g, "nombre": nombreGrupo(g), "cursos": cursos, "precio": c.Precios[g]}
		if total, ok := s.CuposGratis[g]; ok {
			item["cupos_gratis"] = total
		}
		grupos = append(grupos, item)
	}
	modo := ""
	if c.listo() {
		modo = "produccion"
		if c.prueba() {
			modo = "prueba"
		}
	}
	return map[string]any{
		"publica":        c.Publica,
		"secreta_puesta": c.Secreta != "",
		"secreta_pista":  keyHint(c.Secreta),
		"modo":           modo,
		"precios":        c.Precios,
		"grupos":         grupos,
		"recientes":      recientes,
		"por":            c.Por,
		"fecha":          c.Fecha,
	}, nil
}

// adminPagosGet: GET /api/v1/admin/pagos.
func (s *Server) adminPagosGet(w http.ResponseWriter, r *http.Request, p *Principal) {
	c, err := s.leerPagoCfg(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	v, err := s.vistaPagos(r.Context(), c)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, v)
}

// adminPagosPut: PUT /api/v1/admin/pagos {publica?, secreta?, precios}.
func (s *Server) adminPagosPut(w http.ResponseWriter, r *http.Request, p *Principal) {
	var in struct {
		Publica string         `json:"publica"`
		Secreta string         `json:"secreta"`
		Precios map[string]int `json:"precios"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	actual, err := s.leerPagoCfg(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	publica := strings.Join(strings.Fields(in.Publica), "")
	secreta := strings.Join(strings.Fields(in.Secreta), "")
	in.Secreta = ""
	if publica != "" && (entornoLlave(publica) == "" || !strings.HasPrefix(publica, "pk_")) {
		writeErr(w, 400, "publica_invalida", "La llave pública empieza por «pk_test_» o «pk_live_». Cópiala completa desde CulqiPanel → Desarrollo → API Keys.")
		return
	}
	if secreta != "" && (entornoLlave(secreta) == "" || !strings.HasPrefix(secreta, "sk_")) {
		writeErr(w, 400, "secreta_invalida", "La llave secreta empieza por «sk_test_» o «sk_live_». Cópiala completa desde CulqiPanel → Desarrollo → API Keys.")
		return
	}
	nueva := pagoCfg{Publica: actual.Publica, Secreta: actual.Secreta}
	if publica != "" {
		nueva.Publica = publica
	}
	if secreta != "" {
		nueva.Secreta = secreta
	}
	if (nueva.Publica != "") != (nueva.Secreta != "") {
		writeErr(w, 400, "falta_llave", "Pega las dos llaves: la pública (pk_…) y la secreta (sk_…).")
		return
	}
	if nueva.Publica != "" && entornoLlave(nueva.Publica) != entornoLlave(nueva.Secreta) {
		writeErr(w, 400, "llaves_mezcladas", "Las dos llaves deben ser del mismo entorno: las dos de prueba (test) o las dos de producción (live).")
		return
	}
	precios := map[string]int{}
	for g, n := range in.Precios {
		g = strings.TrimSpace(g)
		if n == 0 {
			continue
		}
		if !slices.Contains(s.Inscripcion, g) {
			writeErr(w, 400, "grupo_cerrado", "El grupo «"+g+"» no tiene la inscripción abierta.")
			return
		}
		if n < pagoPrecioMin || n > pagoPrecioMax {
			writeErr(w, 400, "precio_invalido", "El precio de "+nombreGrupo(g)+" va de S/ "+strconv.Itoa(pagoPrecioMin)+" a S/ "+strconv.Itoa(pagoPrecioMax)+" (0 = gratis).")
			return
		}
		precios[g] = n
	}
	if secreta != "" {
		if err := probarLlaveSecreta(r.Context(), secreta); err != nil {
			writeErr(w, 400, "llave_rechazada", err.Error())
			return
		}
	}
	pj, _ := json.Marshal(precios)
	for _, kv := range [][2]string{{keyPagoCulqiPublica, nueva.Publica}, {keyPagoCulqiSecreta, nueva.Secreta}, {keyPagoPrecios, string(pj)},
		{keyPagoPor, p.Email}, {keyPagoFecha, time.Now().UTC().Format(time.RFC3339)}} {
		if err := s.DB.SetSetting(r.Context(), kv[0], kv[1]); err != nil {
			internal(w, err)
			return
		}
	}
	secreta, nueva.Secreta = "", ""
	slog.Info("pagos: configuración guardada", "por", p.Email, "modo", entornoLlave(nueva.Publica), "grupos_con_precio", len(precios))
	c, err := s.leerPagoCfg(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	v, err := s.vistaPagos(r.Context(), c)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, v)
}

// adminPagosBorrarLlaves: DELETE /api/v1/admin/pagos/culqi.
func (s *Server) adminPagosBorrarLlaves(w http.ResponseWriter, r *http.Request, p *Principal) {
	for _, k := range []string{keyPagoCulqiPublica, keyPagoCulqiSecreta} {
		if err := s.DB.SetSetting(r.Context(), k, ""); err != nil {
			internal(w, err)
			return
		}
	}
	slog.Info("pagos: llaves de Culqi quitadas", "por", p.Email)
	c, err := s.leerPagoCfg(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	v, err := s.vistaPagos(r.Context(), c)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, 200, v)
}
