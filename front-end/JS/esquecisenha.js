/* ===== ESQUECI A SENHA: pede o link por e-mail ===== */
const form = document.getElementById("formEsqueci");
const msg = document.getElementById("mensagem");
const botao = form.querySelector('button[type="submit"]');

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (botao.disabled) return;

  const email = document.getElementById("esqueciEmail").value.trim();
  if (!form.reportValidity()) {
    msg.textContent = "Informe um e-mail válido.";
    msg.className = "mensagem erro";
    return;
  }

  botao.disabled = true;
  botao.textContent = "Enviando...";
  msg.textContent = "O servidor pode levar até 1 minuto para responder na primeira vez.";
  msg.className = "mensagem";

  try {
    const resposta = await fetch(`${URL_API}/esqueci-senha`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email })
    });
    const dados = await resposta.json().catch(() => ({}));
    if (resposta.status === 404) throw new Error("O servidor ainda está sendo atualizado. Espere uns minutos e tente de novo.");
    if (!resposta.ok) throw new Error(dados.erro || "Não foi possível enviar agora.");

    msg.textContent = dados.mensagem;
    msg.className = "mensagem ok";
    botao.textContent = "Link enviado";
    // libera para pedir de novo depois de um minuto, se o e-mail não chegar
    setTimeout(() => { botao.disabled = false; botao.textContent = "Enviar de novo"; }, 60000);
  } catch (erro) {
    msg.textContent = erro.message === "Failed to fetch" ? "Não foi possível conectar ao servidor." : erro.message;
    msg.className = "mensagem erro";
    botao.disabled = false;
    botao.textContent = "Enviar link";
  }
});
