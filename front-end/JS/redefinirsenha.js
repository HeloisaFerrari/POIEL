/* ===== NOVA SENHA: aberta pelo link do e-mail (redefinirsenha.html?codigo=...) ===== */
const form = document.getElementById("formRedefinir");
const msg = document.getElementById("mensagem");
const botao = form.querySelector('button[type="submit"]');
const codigo = new URLSearchParams(location.search).get("codigo") || "";

if (!/^[0-9a-f]{64}$/.test(codigo)) {
  msg.textContent = 'Este link não está completo. Abra de novo o link do e-mail ou peça um novo.';
  msg.className = "mensagem erro";
  botao.disabled = true;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (botao.disabled) return;

  const senha = document.getElementById("novaSenha").value;
  const confirma = document.getElementById("confirmaNovaSenha").value;

  if (!form.reportValidity()) {
    msg.textContent = "A senha precisa ter pelo menos 6 caracteres.";
    msg.className = "mensagem erro";
    return;
  }
  if (senha !== confirma) {
    msg.textContent = "As senhas não são iguais.";
    msg.className = "mensagem erro";
    return;
  }

  botao.disabled = true;
  botao.textContent = "Salvando...";
  msg.textContent = "";
  msg.className = "mensagem";

  try {
    const resposta = await fetch(`${URL_API}/redefinir-senha`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo, senha })
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(dados.erro || "Não foi possível salvar a nova senha.");

    msg.textContent = dados.mensagem + " Levando você para o login...";
    msg.className = "mensagem ok";
    setTimeout(() => { window.location.href = "cadastroLogin.html"; }, 2000);
  } catch (erro) {
    msg.textContent = erro.message === "Failed to fetch" ? "Não foi possível conectar ao servidor." : erro.message;
    msg.className = "mensagem erro";
    botao.disabled = false;
    botao.textContent = "Salvar nova senha";
  }
});
