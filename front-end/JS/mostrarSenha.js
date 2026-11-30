/* ===== MOSTRAR / OCULTAR SENHA =====
   Qualquer botão com a classe "ver-senha" e data-alvo="id do campo" vira o "olhinho"
   daquele campo. Só troca o type entre "password" e "text": nada muda no envio do formulário. */
document.querySelectorAll('.ver-senha').forEach((botao) => {
    const campo = document.getElementById(botao.dataset.alvo);
    const icone = botao.querySelector('i');
    if (!campo) return;

    botao.addEventListener('click', () => {
        const mostrar = campo.type === 'password';
        campo.type = mostrar ? 'text' : 'password';
        icone.className = mostrar ? 'bx bx-hide' : 'bx bx-show';
        botao.setAttribute('aria-pressed', String(mostrar));
        botao.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
        botao.title = mostrar ? 'Ocultar senha' : 'Mostrar senha';
        campo.focus();
    });
});
