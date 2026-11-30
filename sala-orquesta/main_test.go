package main

import (
	"testing"
	"time"
)

// salaDePrueba devuelve una sala con reloj manual y un jugador parado en la mesa de encargos.
func salaDePrueba() (*Sala, *Jugador, func(float64)) {
	reloj := time.Date(2026, 11, 25, 18, 30, 0, 0, time.UTC)
	s := nuevaSala("", false)
	s.ahora = func() time.Time { return reloj }
	s.proxNota = reloj.Add(time.Hour)
	j := &Jugador{id: 1, clave: "inv:x", nombre: "Ana", x: mesaX, y: mesaY, visto: reloj.Add(time.Hour)}
	s.jug[j.clave] = j
	pasar := func(seg float64) {
		reloj = reloj.Add(time.Duration(seg * float64(time.Second)))
		s.avanzar()
	}
	return s, j, pasar
}

func tomar(t *testing.T, s *Sala, j *Jugador, tipo string) *Encargo {
	t.Helper()
	for range 40 {
		j.x, j.y = mesaX, mesaY
		j.encargos = nil
		s.accion(j, mensaje{A: "tomar"})
		if e := j.encargos[0]; e.Tipo == tipo {
			return e
		}
	}
	t.Fatalf("no salió un encargo %s", tipo)
	return nil
}

func TestElAgenteHaceElTrabajoYSeEntregaEnElEscenario(t *testing.T) {
	s, j, pasar := salaDePrueba()
	e := tomar(t, s, j, "simple")
	s.accion(j, mensaje{A: "agente", E: e.ID, I: 0})
	pasar(4)
	if e.Pasos[0].Est != "trab" {
		t.Fatalf("a los 4 s el agente sigue trabajando, está %s", e.Pasos[0].Est)
	}
	pasar(1.1)
	s.accion(j, mensaje{A: "entregar", E: e.ID}) // lejos del escenario
	if j.puntos != 0 || len(j.encargos) != 1 {
		t.Fatal("no debe entregar lejos del escenario")
	}
	j.x, j.y = escX, escY
	s.accion(j, mensaje{A: "entregar", E: e.ID})
	if j.puntos != 100 || j.entregas != 1 || len(j.encargos) != 0 {
		t.Fatalf("puntos=%d entregas=%d encargos=%d", j.puntos, j.entregas, len(j.encargos))
	}
}

func TestSubagenteConRolEquivocadoFalla(t *testing.T) {
	s, j, pasar := salaDePrueba()
	j.tomados = 1
	e := tomar(t, s, j, "grande")
	p := e.Pasos[0]
	for i, pa := range p.Partes {
		rol := pa.rol
		if i == 0 {
			rol = (pa.rol + 1) % 3 // la primera parte, a quien no es
		}
		s.accion(j, mensaje{A: "sub", E: e.ID, I: 0, P: i, R: rol})
	}
	pasar(5.1)
	if p.Partes[0].Est != "fallo" || p.Partes[1].Est != "listo" || p.Est == "listo" {
		t.Fatalf("partes: %s %s, paso %s", p.Partes[0].Est, p.Partes[1].Est, p.Est)
	}
	s.accion(j, mensaje{A: "sub", E: e.ID, I: 0, P: 0, R: p.Partes[0].rol})
	pasar(5.1)
	if p.Est != "listo" {
		t.Fatalf("con los tres roles correctos el paso queda listo, está %s", p.Est)
	}
}

func TestPrimerPlanoDejaParado(t *testing.T) {
	s, j, pasar := salaDePrueba()
	j.tomados = 2
	e := tomar(t, s, j, "pruebas")
	s.accion(j, mensaje{A: "agente", E: e.ID, I: 0})
	pasar(4.1)
	s.accion(j, mensaje{A: "fg", E: e.ID, I: 1})
	s.mover(j, 800, 450)
	if j.x != mesaX {
		t.Fatal("en primer plano no se mueve")
	}
	s.accion(j, mensaje{A: "tomar"})
	if len(j.encargos) != 1 {
		t.Fatal("en primer plano no toma encargos")
	}
	pasar(12.1)
	s.mover(j, 800, 450)
	if j.x != 800 || e.Pasos[1].Est != "listo" {
		t.Fatalf("al terminar se libera: x=%v paso=%s", j.x, e.Pasos[1].Est)
	}
}

func TestSegundoPlanoHayQueConsultarAntesDeEntregar(t *testing.T) {
	s, j, pasar := salaDePrueba()
	j.tomados = 2
	e := tomar(t, s, j, "pruebas")
	s.accion(j, mensaje{A: "agente", E: e.ID, I: 0})
	pasar(4.1)
	s.accion(j, mensaje{A: "bg", E: e.ID, I: 1})
	job := e.Pasos[1].Job
	if job == nil || job.destino != "completed" {
		t.Fatal("el primer job de cada jugador termina bien")
	}
	s.mover(j, escX, escY)
	if j.x != escX {
		t.Fatal("en segundo plano sí se mueve")
	}
	s.accion(j, mensaje{A: "entregar", E: e.ID})
	if j.puntos != -multa || len(j.encargos) != 1 {
		t.Fatalf("entregar con el job corriendo se rechaza con multa: puntos=%d", j.puntos)
	}
	pasar(12.1)
	s.accion(j, mensaje{A: "entregar", E: e.ID})
	if len(j.encargos) != 1 || j.puntos != -multa {
		t.Fatal("terminó, pero sin consultar no se entrega (y sin multa nueva)")
	}
	s.accion(j, mensaje{A: "consultar", E: e.ID, I: 1})
	s.accion(j, mensaje{A: "entregar", E: e.ID})
	if len(j.encargos) != 0 || j.puntos != 300-multa {
		t.Fatalf("consultado y completed: se entrega. puntos=%d", j.puntos)
	}
}

func TestJobFallidoYColgado(t *testing.T) {
	s, j, pasar := salaDePrueba()
	j.tomados, j.jobs = 2, 1 // el segundo job falla, el tercero se cuelga
	e := tomar(t, s, j, "pruebas")
	s.accion(j, mensaje{A: "agente", E: e.ID, I: 0})
	pasar(4.1)
	p := e.Pasos[1]
	s.accion(j, mensaje{A: "bg", E: e.ID, I: 1})
	pasar(13)
	s.accion(j, mensaje{A: "consultar", E: e.ID, I: 1})
	if p.Job.Visto != "failed" {
		t.Fatalf("segundo job: failed, vino %s", p.Job.Visto)
	}
	s.accion(j, mensaje{A: "bg", E: e.ID, I: 1}) // relanzar: ahora termina bien
	pasar(13)
	s.accion(j, mensaje{A: "consultar", E: e.ID, I: 1})
	if p.Est != "listo" {
		t.Fatal("el job relanzado termina bien")
	}

	e = tomar(t, s, j, "pruebas")
	s.accion(j, mensaje{A: "agente", E: e.ID, I: 0})
	pasar(4.1)
	p = e.Pasos[1]
	s.accion(j, mensaje{A: "bg", E: e.ID, I: 1})
	if p.Job.destino != "colgado" {
		t.Fatalf("tercer job: colgado, vino %s", p.Job.destino)
	}
	pasar(30)
	s.accion(j, mensaje{A: "consultar", E: e.ID, I: 1})
	if p.Job.Visto != "running" || !p.Job.Quieto {
		t.Fatal("un job colgado sigue running y sin avance")
	}
	s.accion(j, mensaje{A: "matar", E: e.ID, I: 1})
	s.accion(j, mensaje{A: "bg", E: e.ID, I: 1})
	pasar(13)
	s.accion(j, mensaje{A: "consultar", E: e.ID, I: 1})
	if p.Est != "listo" {
		t.Fatal("tras job_kill y relanzar, termina bien")
	}
}

func TestRondaReiniciaYSoloLaLanzaElInstructor(t *testing.T) {
	s, j, pasar := salaDePrueba()
	j.puntos = 500
	s.admin(j, mensaje{A: "ronda", Min: 3})
	if s.fase != "libre" || j.puntos != 500 {
		t.Fatal("un alumno no puede lanzar la ronda")
	}
	j.staff = true
	s.admin(j, mensaje{A: "ronda", Min: 3})
	if s.fase != "ronda" || j.puntos != 0 {
		t.Fatal("el instructor lanza la ronda y todos parten de cero")
	}
	pasar(181)
	if s.fase != "podio" {
		t.Fatalf("a los 3 min hay podio, fase=%s", s.fase)
	}
	s.accion(j, mensaje{A: "tomar"})
	if len(j.encargos) != 0 {
		t.Fatal("en el podio no se juega")
	}
	pasar(46)
	if s.fase != "libre" {
		t.Fatal("después del podio vuelve la práctica libre")
	}
}

func TestNombres(t *testing.T) {
	if nombreCorto("DAVID ALEJANDRO RONCAL VILLANUEVA") != "David Alejandro" {
		t.Fatal(nombreCorto("DAVID ALEJANDRO RONCAL VILLANUEVA"))
	}
	if nombreBueno("x") || !nombreBueno("María José") {
		t.Fatal("validación de nombres")
	}
}
