<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns="http://www.w3.org/1999/xhtml"
xmlns:xo="http://panax.io/xover"
xmlns:session="http://panax.io/session"
xmlns:sitemap="http://panax.io/sitemap"
xmlns:shell="http://panax.io/shell"
xmlns:state="http://panax.io/state"
xmlns:site="http://panax.io/site"
xmlns:meta="http://panax.io/site/meta"
				
xmlns:js="http://panax.io/languages/javascript"
xmlns:login="http://widgets.panaxbi.com/login"
>
	<xsl:output method="xml"
	   omit-xml-declaration="yes"
	   indent="yes"/>

	<xsl:param name="session:debug"/>
	<xsl:param name="login:script-src" select="'login.js'"/>
	<xsl:param name="login:card" select="false()"/>
	<xsl:param name="login:card-logo" select="'./assets/logo.png'"/>
	<xsl:param name="login:card-logo-alt" select="''"/>
	<xsl:param name="meta:login-signup-url"/>
	<xsl:param name="meta:login-reset-url"/>
	<xsl:param name="meta:login-switch-account-url"/>
	<xsl:param name="meta:login-help-url"/>

	<xsl:param name="session:user_login"/>
	<xsl:param name="session:status">unauthorized</xsl:param>
	<xsl:param name="session:connection_id"/>
	<xsl:param name="js:year">new Date().getFullYear()</xsl:param>
	<xsl:param name="js:secure"><![CDATA[location.protocol.indexOf('https')!=-1 || location.hostname=='localhost']]></xsl:param>
	<xsl:param name="site:seed"/>
	<xsl:param name="site:location-host"/>
	<xsl:param name="site:location-pathname"/>
	<xsl:param name="meta:google-signin-client_id"/>
	<xsl:param name="meta:microsoft-signin-client_id"/>

	<xsl:template match="/" priority="-1">
		<xsl:apply-templates mode="login:widget"/>
	</xsl:template>

			<xsl:template name="login:authorizing-content">
		<span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
		<span>Autorizando…</span>
	</xsl:template>

	<xsl:template name="login:authorizing">
		<div class="login-authorizing" role="status" xo-swap="@hidden">
			<xsl:if test="$session:status!='authorizing'">
				<xsl:attribute name="hidden">hidden</xsl:attribute>
			</xsl:if>
			<xsl:call-template name="login:authorizing-content"/>
		</div>
	</xsl:template>

	<xsl:template match="*" mode="login:widget">
		<section class="login" xo:use-attribute-sets="login:widget">
			<xsl:apply-templates select="." mode="login:attributes"/>
			<style>
				<![CDATA[
.login {
	display: -ms-flexbox;
	display: -webkit-box;
	display: flex;
	-ms-flex-align: center;
	-ms-flex-pack: center;
	-webkit-box-align: center;
	align-items: center;
	-webkit-box-pack: center;
	justify-content: center;
	padding-top: 40px;
	padding-bottom: 40px;
	background-color: var(--login-background,#f5f5f5);
    background-image: url(images/background.jpg);
    background-repeat: no-repeat;
    background-size: cover;
	height: 100vh;
	width: 100vw;
}

.login .login-authorizing > .spinner-border {
    margin-inline-end: .375em;
}

.login form {
    gap: 1rem;
    display: flex;
    flex-direction: column;
}

.form-signin {
	min-width: fit-content;
	max-width: 330px;
	padding: 15px;
	margin: 0 auto;
}

.form-signin .checkbox {
	font-weight: 400;
}

.form-signin .form-control {
	position: relative;
	box-sizing: border-box;
	height: auto;
	padding: 10px;
	font-size: 16px;
}

.form-signin .form-control:focus {
	z-index: 2;
}

.form-signin input[type="email"] {
	margin-bottom: -1px;
	border-bottom-right-radius: 0;
	border-bottom-left-radius: 0;
}

.form-signin input[type="password"] {
	margin-bottom: 10px;
	border-top-left-radius: 0;
	border-top-right-radius: 0;
}

.form-signin {
    text-align: center;
}

.form-signin #logo {
	max-height: 25vh;
	max-width: 25vw;
}

.login slot[inert] {
	display: none;
}

div.container:has(div.g_id_signin.signup_button) {
    justify-content: center;
    position: relative;
    display: flex;
}

.fa-spinner {
  display: inline-block;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
			]]>
			</style>
			<script src="{$login:script-src}" fetchpriority="high"/>
			<xsl:choose>
				<xsl:when test="$login:card"><xsl:call-template name="login:card-layout"/></xsl:when>
				<xsl:otherwise><xsl:call-template name="login:form"/></xsl:otherwise>
			</xsl:choose>
		</section>
	</xsl:template>

	<xsl:template match="*" mode="login:attributes"/>

	<xsl:template name="login:card-layout">
		<style><![CDATA[
.login:has(.login-panel) {
	min-height: 100dvh;
	height: auto;
	width: 100%;
	box-sizing: border-box;
	padding: clamp(1rem, 5vw, 3rem);
}
.login-panel {
	box-sizing: border-box;
	width: min(100%, 28rem);
	min-width: 0;
	padding: clamp(1.5rem, 5vw, 2.5rem);
	border: 1px solid #d9e3ec;
	border-radius: .85rem;
	background: #fff;
	color: #24364a;
	box-shadow: 0 12px 32px rgb(25 56 85 / .12);
	text-align: center;
}
.login-panel .login-panel-logo {
	display: block;
	max-width: min(100%, 15rem);
	max-height: 5rem;
	object-fit: contain;
	object-position: center;
	margin: 0 auto 1.5rem;
}
.login-panel h1 {
	font-size: clamp(1.5rem, 4vw, 2rem);
	margin: 0;
}
.login-panel form.form-signin {
	max-width: 19rem;
	min-width: 0;
	text-align: start;
	padding: 0;
	margin: 1.5rem auto 0;
}
.login-panel .login-field {
	display: grid;
	gap: .375rem;
}
.login-panel .login-field input.form-control {
	width: 100%;
	margin: 0;
	border-radius: .375rem;
}
.login-panel .login-authorizing > .spinner-border { margin-inline-end: .375em; }
.login-panel .login-divider {
	display: flex;
	align-items: center;
	gap: .75rem;
	margin: 1.25rem 0 .875rem;
	color: #526477;
}
.login-panel .login-divider::before,
.login-panel .login-divider::after {
	content: "";
	flex: 1;
	border-block-start: 1px solid #d9e3ec;
}
.login-panel .login-providers { display: grid; justify-items: center; gap: .75rem; }
.login-panel .login-links { display: grid; justify-items: center; gap: .625rem; margin-top: 1.5rem; }
.login-panel .login-signup { margin: .5rem 0 0; }
.login-panel .login-copyright { display: block; margin-top: 1.5rem; color: #526477; }
		]]></style>
		<div class="login-panel">
			<img id="logo" class="login-panel-logo" src="{$login:card-logo}" alt="{$login:card-logo-alt}" xo:use-attribute-sets="login:image-attributes">
				<xsl:apply-templates mode="login:image-attributes" select="."/>
			</img>
			<h1>Iniciar sesión</h1>
			<xsl:if test="normalize-space($meta:login-signup-url)">
				<p class="login-signup">¿Primera vez? <a href="{normalize-space($meta:login-signup-url)}">Crear una cuenta</a></p>
			</xsl:if>
			<xsl:call-template name="login:card-form"/>
			<xsl:if test="$session:status!='authorized'">
				<xsl:call-template name="login:card-providers"/>
				<xsl:call-template name="login:card-links"/>
			</xsl:if>
			<small class="login-copyright">©Panax <xsl:value-of select="$js:year"/></small>
		</div>
	</xsl:template>

	<xsl:template name="login:card-form">
		<form class="form-signin" action="javascript:void(0);" onsubmit="var username=document.getElementById('username'); var password=document.getElementById('password'); xover.session.login(username, password, `{$session:connection_id}`);">
			<xsl:choose>
				<xsl:when test="$session:status='authorized'">
					<button type="button" class="btn btn-primary w-100">
						<xsl:attribute name="onclick"><xsl:choose>
							<xsl:when test="$site:seed='#login'">window.location='#'</xsl:when>
							<xsl:otherwise>xo.stores.seed.render()</xsl:otherwise>
						</xsl:choose></xsl:attribute>
						Continuar
					</button>
				</xsl:when>
				<xsl:otherwise>
					<div class="login-field">
						<label for="username">Usuario</label>
						<input type="text" id="username" class="form-control" autocomplete="username" required="" autofocus="" xo-slot="username">
							<xsl:attribute name="value"><xsl:choose>
								<xsl:when test="@username"><xsl:value-of select="@username"/></xsl:when>
								<xsl:otherwise><xsl:value-of select="$session:user_login"/></xsl:otherwise>
							</xsl:choose></xsl:attribute>
						</input>
					</div>
					<div class="login-field">
						<label for="password">Contraseña</label>
						<input type="password" id="password" class="form-control" autocomplete="current-password" required=""/>
					</div>
					<xsl:call-template name="login:submit-button"/>
				</xsl:otherwise>
			</xsl:choose>
		</form>
	</xsl:template>

	<xsl:template name="login:card-providers">
		<xsl:variable name="google" select="normalize-space($meta:google-signin-client_id)"/>
		<xsl:variable name="microsoft" select="normalize-space($meta:microsoft-signin-client_id)"/>
		<xsl:choose>
			<xsl:when test="$js:secure='true' and ($google or $microsoft)">
				<div class="login-alternatives">
					<div class="login-divider" aria-hidden="true">O</div>
					<div class="login-providers">
						<xsl:if test="$google">
							<div xo-static="self::*">
								<div id="g_id_onload" data-client_id="{$google}" data-callback="onGoogleLogin" data-auto_prompt="false"/>
								<div class="g_id_signin" data-type="standard" data-size="large" data-theme="outline" data-text="continue_with" data-logo_alignment="left"/>
							</div>
							<script src="https://accounts.google.com/gsi/client" async="async" defer="defer"/>
						</xsl:if>
						<xsl:if test="$microsoft">
							<script src="https://alcdn.msauth.net/browser/2.14.0/js/msal-browser.min.js"></script>
							<button type="button" class="btn btn-outline-secondary w-100" onclick="login_function()">
								<xsl:if test="$session:status='authorizing'"><xsl:attribute name="disabled">disabled</xsl:attribute></xsl:if>
								Continuar con Microsoft
							</button>
						</xsl:if>
					</div>
				</div>
			</xsl:when>
			<xsl:when test="$google or $microsoft">
				<p class="small text-muted mt-3 mb-0">El acceso con un proveedor externo requiere HTTPS.</p>
			</xsl:when>
		</xsl:choose>
	</xsl:template>

	<xsl:template name="login:card-links">
		<xsl:variable name="reset" select="normalize-space($meta:login-reset-url)"/>
		<xsl:variable name="account" select="normalize-space($meta:login-switch-account-url)"/>
		<xsl:variable name="help" select="normalize-space($meta:login-help-url)"/>
		<xsl:if test="$reset or $account or $help">
			<nav class="login-links" aria-label="Opciones de acceso">
				<xsl:if test="$reset"><a href="{$reset}">Restablecer contraseña</a></xsl:if>
				<xsl:if test="$account"><a href="{$account}">Entrar con otra cuenta</a></xsl:if>
				<xsl:if test="$help"><a href="{$help}">Ayuda para iniciar sesión</a></xsl:if>
			</nav>
		</xsl:if>
	</xsl:template>

	<xsl:template name="login:form">
		<form class="form-signin" onsubmit="var username=document.getElementById('username'); var password=document.getElementById('password'); xover.session.login( username, password, `{$session:connection_id}`);" action="javascript:void(0);">
				<xsl:if test="$session:status='authorized'">
					<xsl:attribute name="onsubmit"></xsl:attribute>
					<xsl:attribute name="action">#</xsl:attribute>
				</xsl:if>
				<img id="logo" src="./assets/logo.png" alt="" class="mx-auto" style="view-transition-name: logo;" xo:use-attribute-sets="login:image-attributes">
					<xsl:apply-templates mode="login:image-attributes" select="."/>
				</img>
				<h1 class="h3 mb-3 font-weight-normal mx-auto">Bienvenido</h1>
				<xsl:choose>
					<xsl:when test="$meta:google-signin-client_id!='' and $js:secure!='true'">
						<h3>Por favor visita</h3>
						<xsl:variable name="url">
							<xsl:value-of select="concat('https://', $site:location-host, $site:location-pathname)"/>
						</xsl:variable>
						<h4>
							<a href="{$url}">
								<xsl:value-of select="$url"/>
							</a>
						</h4>
						<a href="#" onclick="document.querySelector('meta[name=google-signin-client_id]')
					?.remove()">o continúa sin autenticación</a>
					</xsl:when>
					<xsl:otherwise>
						<!--<label for="username" class="sr-only">Username</label>-->
						<input type="text" id="username" class="form-control" placeholder="Username" autocomplete="username" required="" autofocus="" oninvalid="this.setCustomValidity('Escriba su usuario')" oninput="this.setCustomValidity('')" value="{$session:user_login}" xo-slot="username">
							<xsl:if test="(key('login-button','microsoft') or key('login-button','google')) and not($session:debug='true')">
								<xsl:attribute name="disabled"/>
							</xsl:if>
							<xsl:if test="@username">
								<xsl:attribute name="value">
									<xsl:value-of select="@username"/>
								</xsl:attribute>
							</xsl:if>
						</input>
						<xsl:apply-templates mode="login:button" select="."/>
						<p class="mt-5 mb-3 text-muted mx-auto">
							©Panax <xsl:value-of select="$js:year"/>
						</p>
					</xsl:otherwise>
				</xsl:choose>
			</form>
	</xsl:template>

	<xsl:template name="login:submit-button">
		<button type="submit" class="btn btn-primary w-100" xo-swap="@disabled">
                            <xsl:if test="$session:status='authorizing'">
                                <xsl:attribute name="disabled">disabled</xsl:attribute>
                            </xsl:if>
                            <span class="login-submit-label" xo-swap="@hidden">
                                <xsl:if test="$session:status='authorizing'"><xsl:attribute name="hidden">hidden</xsl:attribute></xsl:if>
                                Ingresar
                            </span>
                            <span class="login-authorizing" role="status" xo-swap="@hidden">
                                <xsl:if test="$session:status!='authorizing'"><xsl:attribute name="hidden">hidden</xsl:attribute></xsl:if>
                                <xsl:call-template name="login:authorizing-content"/>
                            </span>
                        </button>
	</xsl:template>

	<xsl:key name="login-button" match="*[/*/@meta:google-signin-client_id]" use="'google'"/>
	<xsl:template mode="login:button" match="*|@*">
		<label for="password" class="sr-only">Password</label>
		<input type="password" id="password" class="form-control" placeholder="Password" autocomplete="current-password" required="" oninvalid="this.setCustomValidity('Escriba su contraseña')" oninput="this.setCustomValidity('')">
			<xsl:if test="$session:status='authorizing' or $session:status='authorized'">
				<xsl:attribute name="style">visibility:hidden;</xsl:attribute>
				<xsl:attribute name="readonly"></xsl:attribute>
			</xsl:if>
		</input>
		<button class="btn btn-lg btn-primary btn-block color-orange" type="submit">
			<xsl:choose>
				<xsl:when test="$session:status='authorized'">
					<xsl:attribute name="type">button</xsl:attribute>
					<xsl:attribute name="onclick">
						<xsl:choose>
							<xsl:when test="$site:seed = '#login'">window.location='#'</xsl:when>
							<xsl:otherwise>xo.stores.seed.render()</xsl:otherwise>
						</xsl:choose>
					</xsl:attribute>
					Continuar
				</xsl:when>
				<xsl:when test="$meta:google-signin-client_id!=''">
					<xsl:attribute name="style">visibility:hidden !important;</xsl:attribute>
				</xsl:when>
				<xsl:when test="$session:status='authorizing'">
					Autorizando... <i class="fas fa-spinner fa-spin"></i>
				</xsl:when>
				<xsl:otherwise>Ingresar</xsl:otherwise>
			</xsl:choose>
		</button>
	</xsl:template>

	<xsl:key name="login-button" match="*[/*/@meta:microsoft-signin-client_id]" use="'microsoft'"/>
	<xsl:template mode="login:button" match="key('login-button','microsoft')">
		<script src="https://alcdn.msauth.net/browser/2.14.0/js/msal-browser.min.js"></script>
		<script><![CDATA[document.getElementById('ms-signin').addEventListener('click', login_function);]]></script>
		<button type="button" class="btn_login" id="ms-signin">
			<xsl:choose>
				<xsl:when test="$session:status='authorized'">
					<xsl:attribute name="type">button</xsl:attribute>
					<xsl:attribute name="onclick">
						<xsl:choose>
							<xsl:when test="$site:seed = '#login'">window.location='#'</xsl:when>
							<xsl:otherwise>xo.stores.seed.render()</xsl:otherwise>
						</xsl:choose>
					</xsl:attribute>
					Continuar
				</xsl:when>
				<xsl:when test="$meta:google-signin-client_id!=''">
					<xsl:attribute name="style">visibility:hidden !important;</xsl:attribute>
				</xsl:when>
				<xsl:when test="$session:status='authorizing'">
					Autorizando... <i class="fas fa-spinner fa-spin"></i>
				</xsl:when>
				<xsl:otherwise>Ingresar con Microsoft</xsl:otherwise>
			</xsl:choose>
		</button>
	</xsl:template>

	<xsl:template mode="login:button" match="key('login-button','google')">
		<xsl:call-template name="login:authorizing"/>
		<link href="https://fonts.googleapis.com/css?family=Roboto" rel="stylesheet" type="text/css"/>
		<script src="https://accounts.google.com/gsi/client" async="" defer=""></script>
		<!--<script src="https://apis.google.com/js/platform.js" async="" defer=""></script>-->
		<xsl:if test="$meta:google-signin-client_id!='' and $js:secure='true' and $session:status!='authorizing'">
			<xsl:variable name="show_prompt">
				<xsl:choose>
					<xsl:when test="$session:status='authorized' or $session:status='authorizing'">false</xsl:when>
					<xsl:otherwise>true</xsl:otherwise>
				</xsl:choose>
			</xsl:variable>
			<div class="container" xo-static="self::*" style="height: 60px;">
				<!--<div class="g-signin2" data-onsuccess="onGoogleLogin" ></div>-->
				<div id="g_id_onload"
				data-client_id="{$meta:google-signin-client_id}"
				data-callback="onGoogleLogin"
				data-auto_prompt="{$show_prompt}"
				data-cancel_on_tap_outside="false">
				</div>
				<div class="g_id_signin signup_button"
					 data-type="standard"
					 data-size="large"
					 data-theme="outline"
					 data-text="sign_in_with"
					 data-shape="rectangular"
					 data-logo_alignment="left">
				</div>
			</div>
		</xsl:if>
	</xsl:template>
</xsl:stylesheet>
