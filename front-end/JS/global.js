/* ===== ENDEREÇO DO BACK-END (API) =====
   No seu computador usa o servidor local; no site publicado (Vercel) usa o servidor do Render.
   Se o endereço do Render mudar, troque SÓ a linha URL_RENDER abaixo. */
const URL_RENDER = "https://poiel-api.onrender.com";
const URL_API = (location.hostname === "localhost" || location.hostname === "127.0.0.1")
    ? "http://localhost:3000"
    : URL_RENDER;

/* ===== GLOBAL: monta a navbar e o footer em todas as páginas =====
   Para mudar um link ou o texto do footer, mude AQUI e vale para o site todo. */

const NAV_POIEL = `
<nav class="nav-poiel" aria-label="Navegação principal">
    <div class="nav-conteudo">
        <a class="nav-marca" href="index.html" aria-label="POIEL, página principal"><img class="nav-logo" src="../img/logo-poiel.png" alt="POIEL"></a>
        <button class="nav-botao" id="nav-botao" type="button" aria-label="Abrir menu" aria-expanded="false" aria-controls="nav-links">
            <span></span><span></span><span></span>
        </button>
        <ul class="nav-links" id="nav-links">
            <li><a href="index.html">Principal</a></li>
            <li><a href="paginadetroca.html">Minhas Trocas</a></li>
            <li><a href="chat.html">Chat</a></li>
            <li><a href="cadastrolivro.html">Cadastro Livro</a></li>
            <li><a href="sobrenos.html">Sobre nós</a></li>
            <li><a href="perfilusuario.html">Meu Perfil</a></li>
        </ul>
    </div>
</nav>`;

const FOOTER_POIEL = `
<footer class="footer-poiel">
    <a class="footer-logo-img" href="index.html" aria-label="POIEL, página principal"><img src="../img/logo-poiel-completa.png" alt="Logo do POIEL"></a>
    <p class="footer-frase">Sua próxima história pode estar na estante de alguém.</p>
</footer>`;

const slotNav = document.getElementById('poiel-navbar');
const slotFooter = document.getElementById('poiel-footer');
if (slotNav) slotNav.outerHTML = NAV_POIEL;
if (slotFooter) slotFooter.outerHTML = FOOTER_POIEL;

/* Menu "hambúrguer" no celular */
const navBotao = document.getElementById('nav-botao');
const navLinks = document.getElementById('nav-links');
if (navBotao && navLinks) {
    navBotao.addEventListener('click', () => {
        const aberto = navLinks.classList.toggle('aberto');
        navBotao.setAttribute('aria-expanded', aberto);
    });
}