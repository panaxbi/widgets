# Loteador sobre Google Maps

Componente XOver `px-loteador` para dibujar polígonos, colocar marcadores y vincular dispositivos. El editor se ejecuta en un iframe de mismo origen para mantener independientes su interfaz y el estado de cada instancia.

En un proyecto que use la regla `^px-(.+) → /widgets/$1.xhtml`, como Neibora, el nombre se resuelve automáticamente. También se puede registrar de forma explícita en `manifest.sources`.

```json
{ "sources": { "px-loteador": "/widgets/loteador.xhtml" } }
```

En una vista XSLT, usa el namespace XHTML.

```xml
<px-loteador xmlns="http://www.w3.org/1999/xhtml"
  config="/ruta/loteador.config.json" label="Mapa del desarrollo"
  lat="22.1" lng="-100.9" zoom="19" />
```

El archivo de configuración pertenece al consumidor. Define `label`, `mapsKey` (clave de navegador autorizada para el dominio), `storageName` (identificador por desarrollo o mapa), `dataBase` (directorio de `stores.json` y los JSON de cada capa), `center` y `zoom`. Los atributos `lat`, `lng` y `zoom` de la instancia tienen prioridad sobre la vista inicial del archivo.

Al montar <px-loteador>, estos atributos admiten los valores true y false. Cada opción está activa por omisión.

| Atributo | Función |
| --- | --- |
| map-zoom | Botones para acercar y alejar el mapa. |
| lot-dimensions | Dibujo, superficie, perímetro y medidas por lado en la tarjeta de selección. |
| lot-zoom | Zoom del dibujo dentro de la tarjeta. Se puede arrastrar el dibujo al ampliarlo. Requiere lot-dimensions. |
| drawing-shortcuts | Deshacer o rehacer al trazar o desplazar el polígono completo. Ctrl+Z deshace y Ctrl+Y o Ctrl+Mayús+Z rehace. |
| center-polygon | Muestra Centrar polígono o Centrar marcador en la tarjeta de selección. Los marcadores se acercan hasta zoom 19 si la vista está más alejada. |
| polygon-label-zoom | Selecciona y encuadra el polígono al pulsar su etiqueta en el mapa. |
| duplicate-polygon | Permite duplicar el polígono seleccionado en su capa. |

```xml
<px-loteador xmlns="http://www.w3.org/1999/xhtml"
  config="/ruta/loteador.config.json" map-zoom="true"
  lot-dimensions="true" lot-zoom="true" drawing-shortcuts="false" />
```

## Archivo, proyectos y selección

**Archivo** permite guardar y cargar una copia en el navegador y descargar o recuperar JSON. La copia local se identifica con `storageName` y el proyecto abierto. Si varias personas comparten el mismo perfil del navegador, también comparten el almacenamiento local. Los permisos de Google corresponden al servidor.

Con un servidor de proyectos, cada sitio define en su propio archivo de configuración la dirección HTTPS del servicio y el proyecto inicial. Ejemplo para San Leonel:

```json
{
  "storageName": "sanleonel",
  "serverUrl": "https://cotizador.panax.it.com/loteador/",
  "serverProject": "sanleonel"
}
```

El widget abre `bridge?project=...` en el origen configurado para que Google valide al usuario allí. El servidor debe autorizar el origen exacto del editor y validar cada operación con la sesión. El editor comprueba origen, ventana e identificador de la respuesta. Cada integración requiere que su servidor implemente el mismo puente. Si se omite `serverProject`, el editor usa `storageName`. La opción `serverUrl` tiene prioridad sobre la API anterior `sharedApi`.

En **Archivo → Nuevo proyecto** se crea un proyecto vacío. **Compartir** autoriza una cuenta de Google por correo o revoca su acceso. El invitado entra desde el mismo sitio y elige **Archivo → Abrir proyecto**. Cada miembro guarda únicamente sus capas y enlaces. Las figuras de otros miembros son de consulta y se actualizan al cargar el proyecto. El servidor comprueba la revisión para impedir que otra pestaña sobrescriba una edición más reciente.

En **Selección**, *Seleccionar todo* incluye las capas propias ocultas. También se puede elegir la capa activa, los elementos visibles o un tipo de elemento visible. Arrastrar con el botón derecho selecciona los marcadores y los polígonos propios visibles completamente contenidos en el rectángulo. Un clic derecho sobre una figura la añade o quita de la selección. En el mapa libre, un clic derecho inicia o termina un trazo. **Trazar** admite clics izquierdos o toques. Durante el trazo, el clic derecho sobre un vértice lo elimina.

## Compatibilidad con mapas anteriores

El editor entiende las capas de puntos y polígonos de San Leonel, incluidas las etiquetas, los estilos y los enlaces entre dispositivos. Sin `serverUrl` ni `sharedApi`, **Guardar** conserva el mapa en el navegador. Para persistencia compartida, `sharedApi` debe ser una URL HTTPS del mismo sitio que implemente el intercambio de revisiones de `mapa.asp` y su autenticación. La clave de edición compartida se introduce en la interfaz y se conserva en la sesión de la pestaña. **Guardar en este navegador** guarda un borrador sin clave ni conexión a la API. El borrador se recupera al recargar y conserva la revisión compartida desde la que se editó.

El editor independiente está en `/widgets/loteador/editor.html?config=/ruta/loteador.config.json`. Para mostrarlo a toda altura en un contenedor, establece `--loteador-height` en el componente. El loteador residencial existente de Neibora sigue leyendo su fuente XOver y no requiere cambios para usar este editor en otra vista.

En despliegues independientes, publica esta carpeta bajo el mismo origen que el archivo de configuración y la API. IIS en San Leonel sirve el editor desde /loteador/widget/ mediante una unión de directorios a esta carpeta. Al trasladar el sitio a otro servidor, configura esa ruta para servir el editor compartido.

La ruta predeterminada del editor es /widgets/loteador/editor.html. Si el sitio usa otra ruta del mismo origen, declárala en el atributo editor. El atributo center acepta el formato latitud,longitud de los enlaces previos de San Leonel.

San Leonel registra el componente en loteador.manifest.json. Su publicación sirve px-loteador.xhtml desde la plantilla compartida widgets/loteador.xhtml y xo.js desde el runtime de XOver. En el servidor actual esas dos rutas se publican mediante enlaces físicos. Si se reemplaza por completo un archivo de origen, vuelve a asociar su enlace en el sitio.

## Distribución entre sitios XOver

La fuente del componente está en widgets/loteador.xhtml y widgets/loteador/. El sitio consumidor mantiene su manifest, su configuración y sus datos. El editor y la configuración se sirven bajo el mismo origen.

San Leonel sirve directamente los archivos compartidos. Para un sitio con publicación estática, el Cotizador usa scripts/sync_loteador.py para generar la copia que se publica. Ejecuta python scripts/sync_loteador.py --source RUTA_A_WIDGETS desde el Cotizador. El script registra los cuatro archivos distribuidos en widget.lock.json. Ejecuta python scripts/sync_loteador.py --check antes de publicar para detectar cambios fuera de esa versión. También puedes pasar --source al verificar para comprobar la copia frente a un checkout concreto.

Para liberar una versión en varios sitios, usa el mismo checkout de widgets fijado a un commit o una etiqueta y distribuye juntos la plantilla, el HTML, el CSS y el JavaScript. La configuración de cada sitio y sus extensiones se mantienen fuera de esos cuatro archivos.

## Google Drive personal

Activa el proveedor en la configuración de la instancia o en el componente.

~~~xml
<px-loteador config="/sanleonel/loteador.config.json"
  storage="google-drive" google-client-id="ID_WEB.apps.googleusercontent.com"
  drive-folder="Loteador" autosave="true" sharing="true" />
~~~

El JSON equivalente usa storage, googleClientId, driveFolder, autosave y sharing. Los atributos explícitos tienen prioridad. Sin storage="google-drive" se conserva el comportamiento anterior. La configuración del sitio puede incluir googlePickerKey si usa una clave de navegador restringida al selector. Habilita Google Drive API y Google Picker API en el mismo proyecto del cliente OAuth web. Registra los orígenes HTTPS exactos en JavaScript, sin rutas. El cliente pide solo drive.file mediante Google Identity Services. No se instala un secreto de cliente ni se guardan tokens en el navegador. Desconectar descarta el token de la sesión. Para retirar el consentimiento usa la configuración de la cuenta de Google.

Archivo → Guardar en Google Drive guarda la primera copia con nombre y después actualiza la aportación de la cuenta conectada. Nuevo proyecto crea un mapa vacío. Guardar como crea una copia independiente de tus elementos. Proyectos recientes muestra hasta ocho archivos autorizados por fecha de modificación. Para abrir una invitación nueva, usa Abrir desde Google Drive → Buscar compartidos en Drive y selecciona el archivo principal y los archivos de aportaciones de la misma carpeta. Si se agregaron colaboradores, repite la selección para autorizar sus archivos.

Cada proyecto usa una carpeta privada dentro de Loteador. Compartir invita por correo a leer esa carpeta completa. No coloques archivos ajenos al proyecto en ella. Los editores reciben permiso de escritura en una aportación individual. El widget dibuja las demás aportaciones como capas de consulta, separadas de la edición. Drive conserva la propiedad de todos los archivos en la cuenta creadora. El propietario conserva control sobre ellos fuera del editor. Retirar acceso elimina la escritura directa y la lectura de la carpeta, conservando el contenido aportado. Permisos otorgados por separado en Drive y copias descargadas quedan fuera de ese proceso.

El autoguardado revisa cada 15 segundos si hay cambios en un proyecto de Drive editable y guarda un borrador local por usuario y archivo. Al volver a abrir ese proyecto se ofrece recuperar el borrador. Guardar en Google Drive es una acción explícita. Antes de escribir se comprueba la versión remota. Si cambió, guarda una copia con otro nombre y abre la última versión. Esta comprobación no es una transacción entre dos escrituras simultáneas. No hay edición colaborativa en tiempo real. Cerrar proyecto de Drive vuelve al mapa inicial del sitio. Las opciones del servidor Panax se mantienen separadas cuando hay serverUrl.

Prueba de interfaz con datos simulados en Edge y playwright-core desde widgets. Configura LOTEADOR_BASE con la URL HTTPS del sitio de prueba y LOTEADOR_CONFIG con la ruta local al JSON con clave de Maps. Ejecuta node tests/loteador-drive.cjs. Las peticiones de identidad y Drive se interceptan en un perfil de prueba, sin invitaciones reales.
