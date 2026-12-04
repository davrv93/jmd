# Reglas del negocio · despacho de lotes

Botica de barrio con un almacén. Estas reglas las dictó la química farmacéutica
responsable (DT) y son las que manda el sistema.

1. **FEFO.** Al despachar, sale primero el lote que **vence antes**, aunque haya
   llegado después.
2. **Nada vencido ni por vencer hoy.** Un lote cuya fecha de vencimiento es hoy
   **o anterior** no se despacha: se separa para devolución. Da igual la hora del
   día en que se despache.
3. **Un despacho puede partirse** entre varios lotes del mismo SKU.
4. **Todo o nada.** Si el stock vendible no alcanza para la cantidad pedida, el
   despacho falla con `STOCK_INSUFICIENTE` y **no se descuenta nada** de ningún lote.
5. Las fechas de vencimiento se guardan tal como vienen impresas: `DD/MM/AAAA`.
