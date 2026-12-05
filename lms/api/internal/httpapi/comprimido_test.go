package httpapi

import (
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

func TestServirComprimido(t *testing.T) {
	web := fstest.MapFS{
		"assets/a.css":    {Data: []byte("body{}")},
		"assets/a.css.br": {Data: []byte("BR")},
		"assets/a.css.gz": {Data: []byte("GZ")},
		"build/b.js":      {Data: []byte("js")},
	}
	casos := []struct{ p, acepta, cuerpo, enc string }{
		{"/assets/a.css", "gzip, deflate, br", "BR", "br"},
		{"/assets/a.css", "gzip", "GZ", "gzip"},
		{"/assets/a.css", "", "", ""},
		{"/build/b.js", "br", "", ""},
	}
	for _, c := range casos {
		r := httptest.NewRequest("GET", c.p, nil)
		r.Header.Set("Accept-Encoding", c.acepta)
		w := httptest.NewRecorder()
		ok := servirComprimido(w, r, web, c.p)
		if ok != (c.enc != "") || w.Header().Get("Content-Encoding") != c.enc || (ok && w.Body.String() != c.cuerpo) {
			t.Errorf("%s [%s]: ok=%v enc=%q cuerpo=%q", c.p, c.acepta, ok, w.Header().Get("Content-Encoding"), w.Body.String())
		}
		if ok && w.Header().Get("Content-Type") != "text/css; charset=utf-8" {
			t.Errorf("tipo %q", w.Header().Get("Content-Type"))
		}
	}
}
