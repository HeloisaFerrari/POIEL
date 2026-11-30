/* ===== SANFONA "Trabalho, Tecnologia e Poder" =====
   Clicar no título abre o texto; clicar de novo fecha. Cada cartão abre e fecha sozinho.
   A animação fica no CSS (classe "is-open"); aqui só trocamos a classe e o aria-expanded. */
document.querySelectorAll('.thematic-card').forEach((cartao) => {
    const botao = cartao.querySelector('.thematic-toggle');
    if (!botao) return;

    botao.addEventListener('click', () => {
        const abrir = !cartao.classList.contains('is-open');
        cartao.classList.toggle('is-open', abrir);
        botao.setAttribute('aria-expanded', String(abrir));
    });
});
