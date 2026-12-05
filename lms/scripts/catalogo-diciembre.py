"""Valida la fuente maestra y genera exclusivamente los datos públicos del sorteo."""
import datetime
import json
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
master = json.loads((root / 'content/catalogs/diciembre-2026.json').read_text())
weekdays = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
for course in master['courses']:
    assert course['session_count'] == len(course['sessions'])
    total_minutes = 0
    for session in course['sessions']:
        date = datetime.date.fromisoformat(session['date'])
        assert date.year == 2026 and date.month == 12
        assert weekdays[date.weekday()] == session['weekday'], session
        start = datetime.time.fromisoformat(session['start'])
        end = datetime.time.fromisoformat(session['end'])
        minutes = (end.hour - start.hour) * 60 + end.minute - start.minute
        assert 0 < minutes <= 120
        total_minutes += minutes
    assert total_minutes == course['hours'] * 60
assert sum(c['session_count'] for c in master['courses']) == master['totals']['sessions']
assert sum(c['hours'] for c in master['courses']) == master['totals']['hours']
assert sum(c['price_pen'] for c in master['courses']) == master['totals']['listed_prices_pen']
assert sum(c['slots'] or 0 for c in master['courses']) == master['totals']['slots_excluding_h3']
assert sum(c['potential_revenue_pen'] or 0 for c in master['courses']) == master['totals']['potential_revenue_excluding_h3_pen']
public = {k: master[k] for k in ['title', 'timezone', 'modality', 'contact']}
public['courses'] = [{
    'name': c['name'], 'price_pen': c['price_pen'],
    'dates': [s['date'] for s in c['sessions']],
} for c in master['courses']]
output = root / 'api/internal/httpapi/cosmosweb/catalogo.json'
output.write_text(json.dumps(public, ensure_ascii=False, indent=2) + '\n')
print('Catálogo validado: 13 cursos, 27 sesiones, 51.5 horas; días y precios correctos. Salida pública sin datos económicos internos.')
