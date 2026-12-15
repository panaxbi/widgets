# Localizador de lugares

## Prueba en casa

Abrir `demo.html` desde el servidor HTTPS del proyecto, con `/widgets/` apuntando a este repositorio y `/xover/xo.js` al framework. Ruta: `/widgets/place-guide/demo.html`. No abrir como archivo local ni por HTTP desde la IP de la computadora: los sensores requieren contexto seguro. Esta página no se ha publicado automáticamente.

1. En el celular, escribir un nombre y tocar **Registrar aquí con ubicación**. Aceptar ubicación; el lugar y su precisión quedan guardados en el navegador.
2. Seleccionar el lugar, tocar **Mostrar lugar** y **Guíame**. Probar al aire libre si el margen GPS es mayor que el tamaño de la casa.
3. Para interiores, situarse en una referencia fija, mirar hacia el destino e introducir la distancia medida. Tocar **Registrar lugar desde esta referencia** y permitir orientación.
4. Girar el teléfono, seleccionar el lugar y tocar **Mostrar lugar**, después **Estoy en la referencia · Activar flecha**. La flecha debe volver a apuntar al lugar registrado al girar el teléfono. Esta prueba mantiene la posición en la referencia; no sigue desplazamientos dentro de la casa ni reconoce habitaciones.
5. Recargar para comprobar persistencia y usar **Eliminar seleccionado** para borrar. Los lugares no se comparten entre dispositivos. La cámara del componente se puede activar durante la guía; no añade reconocimiento visual.

Pendiente: verificar en un teléfono real y en el servidor HTTPS consumidor. La prueba interior codifica un vector medido en coordenadas sintéticas exclusivamente en memoria/configuración: no representa una ubicación geográfica real.

Componente XOver `px-place-guide` para estacionamientos, mesas, asientos y puestos. La aplicación anfitriona conserva la asignación, los permisos de acceso y los datos personales. No contiene asignaciones ni coordenadas reales por defecto.

Registrar en el manifest del proyecto consumidor:

```json
{"sources":{"px-place-guide":"/widgets/place-guide/place-guide.xhtml"}}
```

Desde una vista XSLT generar `<px-place-guide xmlns="http://www.w3.org/1999/xhtml"/>`. Una vez compuesto el componente, asignar su propiedad `configuration` (no un atributo JSON):

```js
guide.configuration = {
  label: 'Tu mesa',
  assignment: 'Mesa 12 · Lugar 3',
  map: '/assets/evento/plano.svg',
  route: [
    { label: 'Entrada del salón', x: 10, y: 90 },
    { label: 'Sigue por el pasillo central', x: 50, y: 50 },
    { label: 'Mesa 12 · Lugar 3', x: 70, y: 20 }
  ]
};
```

`x` e `y` son porcentajes del plano. Cada punto puede incluir `latitude` y `longitude` verificadas: con una posición y brújula absoluta disponibles se muestra la flecha y distancia aproximada hacia ese punto. Los puntos se confirman manualmente; no hay llegada automática ni cálculo de rutas. El anfitrión debe proporcionar un recorrido por caminos transitables. Reemplazar `configuration` reinicia el recorrido y detiene los sensores.

`updatePosition({latitude, longitude, accuracy})` permite al proyecto aportar una posición de referencia. El escaneo/validación de QR y la traducción a coordenadas pertenecen al consumidor; este componente no incluye lector de QR.

Eventos `place-step` y `place-arrival`, con propagación a través del shadow DOM, entregan `{assignment, step, waypoint}`. El consumidor puede cargar una segunda configuración después de la llegada (por ejemplo, de cajón a casa). `stopGuide()` libera ubicación, cámara y orientación; también se ejecuta al retirar la instancia. El slot `details` admite información adicional del proyecto.

Estilo configurable mediante `--place-guide-accent`, `--place-guide-text` y `--place-guide-background`; valores predeterminados verde Neibora. Los elementos visibles se exponen con `part`.

## Cámara y orientación

Requiere HTTPS, permisos de cámara/ubicación/orientación y un dispositivo compatible. La cámara muestra una superposición de orientación, no realidad aumentada con anclaje espacial. No identifica visualmente cajones, mesas o asientos. En interiores, usar el plano y puntos de referencia confirmados. Sin brújula absoluta no se dibuja una flecha engañosa.

## Verificación en dispositivo pendiente

Probar composición real con el manifest consumidor, dos instancias independientes, cambios de configuración, permisos rechazados, llegada, retirada del DOM y liberación de cámara. Verificar orientación en iOS/Android en el recinto antes de uso operativo. Las coordenadas y el plano del ejemplo son ilustrativos.
