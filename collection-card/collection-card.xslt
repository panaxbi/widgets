<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns="http://www.w3.org/1999/xhtml" xmlns:card="http://panax.io/widget/collection-card" exclude-result-prefixes="card">
  <!-- Override card:content in the consuming stylesheet; actions retain this node's scope. -->
  <xsl:template match="*|@*" mode="card:widget">
    <xsl:param name="remove-event" select="''"/>
    <xsl:param name="remove-label">Quitar elemento</xsl:param>
    <link rel="stylesheet" href="/widgets/collection-card/collection-card.css"/>
    <div class="collection-card">
      <div class="collection-card-content"><xsl:apply-templates select="." mode="card:content"/></div>
      <xsl:if test="$remove-event != ''">
        <button type="button" class="collection-card-remove" data-card-event="{$remove-event}" onclick="scope.dispatch(this.dataset.cardEvent)" title="{$remove-label}" aria-label="{$remove-label}">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/>
            <path d="M14.5 3a.5.5 0 0 1-.5.5h-.538l-.853 9.66A2 2 0 0 1 10.617 15H5.383a2 2 0 0 1-1.992-1.84L2.538 3.5H2a.5.5 0 0 1 0-1h3V2a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.5h3a.5.5 0 0 1 .5.5M6 2v.5h4V2zM3.542 3.5l.845 9.572a1 1 0 0 0 .996.928h5.234a1 1 0 0 0 .996-.928l.845-9.572z"/>
          </svg>
        </button>
      </xsl:if>
    </div>
  </xsl:template>
  <xsl:template match="*|@*" mode="card:content"/>
  <xsl:template match="*|@*" mode="card:add">
    <xsl:param name="event">add</xsl:param>
    <xsl:param name="label">Agregar elemento</xsl:param>
    <link rel="stylesheet" href="/widgets/collection-card/collection-card.css"/>
    <button type="button" class="collection-card-add" data-card-event="{$event}" onclick="scope.dispatch(this.dataset.cardEvent)" title="{$label}" aria-label="{$label}">
      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path fill-rule="evenodd" d="M8 2a.5.5 0 0 1 .5.5v5h5a.5.5 0 0 1 0 1h-5v5a.5.5 0 0 1-1 0v-5h-5a.5.5 0 0 1 0-1h5v-5A.5.5 0 0 1 8 2"/>
      </svg>
    </button>
  </xsl:template>
</xsl:stylesheet>
