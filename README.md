# 🐱 Gatitos huérfanos — seguimiento de peso

Portal personal para llevar el control de peso de 4 gatitos huérfanos criados con
biberón. Pensado para consultarlo desde el móvil y enseñárselo al veterinario.

HTML, CSS y JavaScript sin frameworks, sin build step y sin dependencias de npm.
Se sirve como archivos estáticos en GitHub Pages. Chart.js se carga por CDN.

## Qué muestra

- **Tarjetas**: peso actual de cada gatito, ganancia del último día y edad en días.
- **Curva de crecimiento**: las 4 líneas juntas, o la de un solo gatito con la media
  de la camada punteada como referencia. El eje X va en días de vida, así que la
  separación entre puntos es proporcional al tiempo real transcurrido.
- **Ganancia diaria**: g/día de cada gatito y media de la camada.
- **Historial**: tabla con un día por fila.

## Archivos

| Archivo      | Qué es                                            |
|--------------|---------------------------------------------------|
| `index.html` | Estructura de la página                           |
| `styles.css` | Estilos, mobile-first                             |
| `app.js`     | Toda la lógica                                    |
| `data.json`  | **Los datos.** La fuente de verdad                |

## Cómo se editan los datos

GitHub Pages sirve archivos estáticos: el navegador no puede escribir en el
repositorio. Por eso editar y guardar son dos pasos separados.

1. Pulsa **✏️ Editar** sobre la tabla. Se desbloquean los campos.
2. Cambia pesos, añade días o borra filas.
3. Pulsa **Guardar**. Los cambios quedan en este navegador (localStorage).
4. Aparece abajo la barra **⚠ Cambios sin exportar**. Pulsa **Descargar** (o
   **Copiar JSON**) y sustituye el `data.json` del repositorio con ese contenido.
5. Haz commit. Al recargar la página, el aviso desaparece.

Mientras el aviso siga visible, lo que ves en pantalla **todavía no está en el
repositorio**: si abres la página en otro dispositivo, verás los datos antiguos.

**Salir sin guardar** descarta los cambios de esa edición y deja la tabla como
estaba al entrar. Durante la edición no se guarda nada: solo al pulsar Guardar.

### Editar el `data.json` directamente desde GitHub

Alternativa sin pasar por la interfaz: abre `data.json` en GitHub, pulsa el lápiz,
edita y haz commit. El formato es el mismo que genera el botón de descarga.

## Pesajes: cualquier fecha, no hace falta que sean diarios

Cada fila lleva su propia fecha, así que puedes pesar cuando quieras y saltarte los
días que haga falta. Al pulsar **+ Añadir día** viene propuesta la fecha de hoy,
pero puedes cambiarla: si pones una fecha anterior, la fila se coloca sola en su
sitio en la tabla y en el gráfico.

Como los intervalos son irregulares, la interfaz evita comparar cifras que no son
comparables:

- El gráfico usa **días de vida** en el eje X, no una casilla por pesaje. Un hueco
  de dos semanas se dibuja el doble de largo que uno de una semana.
- Las tarjetas muestran la ganancia total **y el ritmo en g/día** cuando entre dos
  pesajes ha pasado más de un día (`+211 g en 13 días · +16.2 g/día`).
- Cada tarjeta indica cuándo fue el último pesaje. Si hace 3 días o más, sale en
  naranja para que no confundas un dato viejo con el actual.

## Avisos automáticos

- **Valor poco plausible**: al teclear un peso raro, el campo se marca en naranja
  con el valor previo de referencia. Es un aviso, no un bloqueo — puedes guardarlo
  igualmente. Se calcula sobre el **porcentaje** del peso anterior, no sobre gramos
  fijos: 25 g/día es enorme para un recién nacido de 130 g y normal para uno de
  600 g. Dos reglas:
  - **Subida** de más de un 25 % del peso previo **por día**. Se divide entre los
    días transcurridos porque el crecimiento se acumula: +200 g en dos semanas es
    normal, en un día no.
  - **Bajada** de más de un 10 % del peso previo **en total**, sin dividir entre
    días. Repartir una caída enorme entre muchos días la disimularía: teclear 60
    donde ponía 592, con 13 días de por medio, sale a solo −7 %/día y se colaría.
- **Valores estimados**: el asterisco bajo cada celda marca un peso como estimado
  (interpolado, no medido). Se muestra con `*` naranja en la tabla, en las tarjetas
  y en el gráfico (punto hueco), y queda registrado en el JSON.

## Estructura de `data.json`

```json
{
  "meta": {
    "titulo": "Gatitos huérfanos",
    "fechaNacimiento": "2026-07-11",
    "fechaRescate": "2026-07-12",
    "descripcion": "..."
  },
  "gatitos": [
    { "id": "atigrado", "nombre": "Atigrado", "color": "#B5651D" }
  ],
  "pesos": [
    {
      "fecha": "2026-07-25",
      "valores": {
        "atigrado": { "g": 232 },
        "blanco-gris": { "g": 207, "estimado": true }
      }
    }
  ]
}
```

Detalles del formato:

- Fechas en ISO `YYYY-MM-DD`. La interfaz las muestra como `dd/mm`. No tienen que
  ser consecutivas ni ir en orden: se ordenan solas al cargar y al exportar.
- Los pesos son enteros en **gramos**.
- `"estimado": true` es opcional; si falta, el valor es una medición real.
- Un gatito **ausente** en `valores` significa que ese día no se pesó. En la tabla
  sale `—` y el gráfico une la línea por encima del hueco.
- `horaPesaje` es opcional y ya no se usa: los pesajes dejaron de ser a hora fija.
- El `id` es la clave estable: si cambias el `nombre` de un gatito, el historial
  se conserva. Cambiar un `id` sí rompe el vínculo con los pesos anteriores.

## Cálculos

- **Ganancia desde el anterior** (tarjetas): diferencia entre los dos últimos
  pesajes. Si entre ellos ha pasado más de un día, añade el ritmo diario
  ("+211 g en 13 días · +16.2 g/día").
- **Ganancia diaria** (estadísticas): `(último peso − primer peso) / días
  transcurridos`. No es la media de las diferencias diarias: con huecos de pesaje
  esa media sale inflada, porque cuenta un salto de varios días como si fuera uno.
- **Media de la camada**: media de las ganancias diarias de los 4 gatitos.
- **Edad**: días desde `fechaNacimiento` hasta hoy.

## Publicar en GitHub Pages

Los 4 archivos van en la raíz del repositorio (o en `/docs`). Después, en
**Settings → Pages**, elige la rama y la carpeta. Todas las rutas son relativas,
así que funciona igual en `usuario.github.io/gatitos/`.

## Desarrollo local

`fetch()` no funciona abriendo el `index.html` con doble clic (`file://`): hace
falta un servidor HTTP.

```bash
python3 -m http.server 8123
```

Y abre http://localhost:8123.

## Añadir o quitar un gatito

Edita el array `gatitos` de `data.json`. La interfaz se adapta sola: tarjetas,
columnas de la tabla, líneas del gráfico y chips de filtro salen de ahí. Con más
de 4, la tabla del móvil hará scroll horizontal.
