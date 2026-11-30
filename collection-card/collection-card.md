# Collection card

Widget XSLT para presentar un elemento de una colección con botón de quitar esquinado y un placeholder de borde discontinuo para agregar. No tiene estado ni requiere registrar un web component. Los eventos y el contenido pertenecen a la aplicación.

Importar `/widgets/collection-card/collection-card.xslt` con el namespace `xmlns:card="http://panax.io/widget/collection-card"`.

```xml
<xsl:template match="Item">
  <xsl:apply-templates select="." mode="card:widget">
    <xsl:with-param name="remove-event">items.quitar</xsl:with-param>
    <xsl:with-param name="remove-label">Quitar elemento</xsl:with-param>
  </xsl:apply-templates>
</xsl:template>

<xsl:template match="Item" mode="card:content">
  <strong><xsl:value-of select="@nombre"/></strong>
</xsl:template>

<xsl:template match="Items">
  <div class="mi-cuadricula">
    <xsl:apply-templates select="Item"/>
    <xsl:apply-templates select="." mode="card:add">
      <xsl:with-param name="event">items.agregar</xsl:with-param>
      <xsl:with-param name="label">Agregar elemento</xsl:with-param>
    </xsl:apply-templates>
  </div>
</xsl:template>
```

`card:widget` conserva el scope del elemento; `card:add` conserva el nodo donde se invoca (en el ejemplo, `Items`). Los botones hacen `scope.dispatch(...)`; el consumidor registra sus handlers con `xover.listener.on`. No se fija un store ni se modifica el XML desde el widget. Omitir `remove-event` oculta el botón de quitar. `card:content` se personaliza por tipo de nodo; por defecto está vacío.

La cuadrícula y los datos editables los define el consumidor. `collection-card.css` se carga desde la transformación y oculta ambos controles al imprimir. Se puede personalizar con `--collection-card-border`, `--collection-card-shadow`, `--collection-card-padding`, `--collection-card-min-height`, `--collection-card-outline`, `--collection-card-color`, `--collection-card-button-background` y `--collection-card-hover-background`.

Prueba: `node collection-card/tests/browser.cjs`, con Playwright y Edge instalados. Usa dos documentos XML independientes; comprueba contenido, scope de agregar y quitar, eliminación opcional, activación por teclado y estilos de impresión. `CARD_TEST_RUNTIME` permite indicar la ruta de `xo.js`.
