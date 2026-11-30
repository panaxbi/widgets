const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const assert=require('node:assert/strict');
const widgets=path.resolve(__dirname,'../..');
const runtime=process.env.CARD_TEST_RUNTIME || path.resolve(widgets,'../development/xover/xo.js');
const fixtures={
 '/': ['text/html',`<!doctype html><html><head><meta name="xo-mode" content="modern"><link rel="xover-manifest" href="/manifest.json"><script src="/xover/xo.js"></script></head><body><section xo-source="#left" xo-stylesheet="/cards.xslt"></section><section xo-source="#right" xo-stylesheet="/cards.xslt"></section><script>
 xover.listener.on('demo.add',function(){if(this.nodeName!=='Collection')throw Error('Wrong add scope');const item=this.ownerDocument.createElement('Entry');item.setAttribute('label','Nuevo');this.appendChild(item)});
 xover.listener.on('demo.remove',function(){if(this.nodeName!=='Entry')throw Error('Wrong remove scope');this.remove()});
 </script></body></html>`],
 '/manifest.json':['application/json',JSON.stringify({sources:{'#left':'/left.xml','#right':'/right.xml'}})],
 '/left.xml':['text/xml','<Collection id="left"><Entry label="Izquierda"/><Entry label="Protegido" readonly="true"/></Collection>'],
 '/right.xml':['text/xml','<Collection id="right"><Entry label="Derecha"/><Entry label="Protegido" readonly="true"/></Collection>'],
 '/cards.xslt':['text/xml',`<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns="http://www.w3.org/1999/xhtml" xmlns:card="http://panax.io/widget/collection-card" exclude-result-prefixes="card"><xsl:import href="/widgets/collection-card/collection-card.xslt"/><xsl:template match="/"><xsl:apply-templates/></xsl:template><xsl:template match="Collection"><section data-collection="{@id}" style="display:grid;grid-template-columns:repeat(3,200px);gap:24px;margin:24px"><xsl:apply-templates select="Entry"/><xsl:apply-templates select="." mode="card:add"><xsl:with-param name="event">demo.add</xsl:with-param><xsl:with-param name="label">Agregar ficha</xsl:with-param></xsl:apply-templates></section></xsl:template><xsl:template match="Entry"><xsl:apply-templates select="." mode="card:widget"><xsl:with-param name="remove-event"><xsl:if test="not(@readonly)">demo.remove</xsl:if></xsl:with-param><xsl:with-param name="remove-label">Quitar ficha</xsl:with-param></xsl:apply-templates></xsl:template><xsl:template match="Entry" mode="card:content"><strong><xsl:value-of select="@label"/></strong></xsl:template></xsl:stylesheet>`]
};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const fixture=fixtures[url.pathname];
 if(fixture){res.setHeader('Content-Type',fixture[0]);res.end(fixture[1]);return;}
 let file=url.pathname==='/xover/xo.js'?runtime:null;
 if(['/widgets/collection-card/collection-card.xslt','/widgets/collection-card/collection-card.css'].includes(url.pathname))file=path.join(widgets,'collection-card',path.basename(url.pathname));
 if(!file){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/xml');fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/`);
 const left=page.locator('[data-collection="left"]');const right=page.locator('[data-collection="right"]');
 await left.getByRole('button',{name:'Agregar ficha'}).waitFor();await right.getByRole('button',{name:'Agregar ficha'}).waitFor();
 assert.equal(await left.locator('.collection-card').count(),2);assert.equal(await right.locator('.collection-card').count(),2);
 assert.equal(await left.locator('.collection-card').last().getByRole('button').count(),0);
 await left.getByRole('button',{name:'Agregar ficha'}).click();await page.waitForFunction(()=>xover.stores['#left'].document.querySelectorAll('Entry').length===3);
 assert.equal(await right.locator('.collection-card').count(),2);
 await left.getByRole('button',{name:'Quitar ficha'}).first().click();await page.waitForFunction(()=>xover.stores['#left'].document.querySelectorAll('Entry').length===2);
 assert.equal(await left.locator('.collection-card-content').first().textContent(),'Protegido');
 await right.getByRole('button',{name:'Agregar ficha'}).press('Enter');await page.waitForFunction(()=>xover.stores['#right'].document.querySelectorAll('Entry').length===3);
 assert.equal(await left.locator('.collection-card').count(),2);
 await page.emulateMedia({media:'print'});
 assert.equal(await page.locator('.collection-card:visible').count(),5);assert.equal(await page.getByRole('button').count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS: two documents, caller content/actions, node scopes, optional removal, keyboard and print.');
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
