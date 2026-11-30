// ============================================================
// POIEL — Mensagens
// Usa o mesmo login do resto do site: o token e o usuário que o login.js
// guarda no localStorage. URL_API vem do global.js.
// ============================================================

const token = localStorage.getItem('token');
const usuarioAtual = JSON.parse(localStorage.getItem('usuario') || 'null');

let contatoAtivo = null;
let ultimaMsgId = 0;
let timerPolling = null;

const $ = id => document.getElementById(id);

// Sem login, não tem chat: vai para a tela de login
if (!token || !usuarioAtual) {
  window.location.href = 'cadastroLogin.html';
}

// Login vencido ou inválido: limpa e volta para a tela de login
function sessaoExpirada() {
  clearInterval(timerPolling);
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  window.location.href = 'cadastroLogin.html';
}

// ============================================================
// 1. CAMADA DE API
// ============================================================
async function chamarApi(rota, opcoes = {}) {
  try {
    const resposta = await fetch(`${URL_API}${rota}`, {
      ...opcoes,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token
      }
    });
    if (resposta.status === 401) {
      sessaoExpirada();
      return { erro: 'Faça login para continuar' };
    }
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) return { erro: dados.erro || 'Erro no servidor.' };
    return dados;
  } catch {
    return { erro: 'Não foi possível conectar ao servidor.' };
  }
}

const api = {
  get: rota => chamarApi(rota),
  post: (rota, corpo) => chamarApi(rota, { method: 'POST', body: JSON.stringify(corpo) })
};

// ============================================================
// 2. ENTRADA
// ============================================================
if (token && usuarioAtual) {
  $('app').hidden = false;
  $('usuario-logado').textContent = usuarioAtual.nome || usuarioAtual.email;
  carregarContatos();
}

// ============================================================
// 3. CONTATOS
// ============================================================
$('form-contato').addEventListener('submit', async e => {
  e.preventDefault();
  $('contato-erro').textContent = '';
  const email = $('contato-email').value.trim();
  if (!email) return;

  const r = await api.post('/chat/contatos', { email });
  if (r.erro) {
    $('contato-erro').textContent = r.erro;
    return;
  }
  $('contato-email').value = '';
  await carregarContatos();
});

async function carregarContatos() {
  const r = await api.get('/chat/contatos');
  if (r.erro) {
    $('contato-erro').textContent = r.erro;
    return;
  }

  $('lista-contatos').innerHTML = '';
  (r.contatos || []).forEach(c => {
    const li = document.createElement('li');
    if (contatoAtivo && contatoAtivo.email === c.email) li.classList.add('ativo');

    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.style.background = corDe(c.email);
    avatar.textContent = '🐈';

    const info = document.createElement('div');
    info.className = 'contato-info';

    const nome = document.createElement('strong');
    nome.textContent = c.nome || c.email;

    const detalhe = document.createElement('small');
    detalhe.textContent = c.curso_tecnico
      ? `${c.curso_tecnico} • ${c.modulo || ''}`
      : c.email;

    info.appendChild(nome);
    info.appendChild(detalhe);
    li.appendChild(avatar);
    li.appendChild(info);

    li.addEventListener('click', () => abrirChat(c, li));
    $('lista-contatos').appendChild(li);
  });
}

function corDe(email) {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h}, 45%, 82%)`;
}

// ============================================================
// 4. CONVERSA (busca mensagens novas a cada 2,5 s)
// ============================================================
async function abrirChat(contato, li) {
  document.querySelectorAll('#lista-contatos li').forEach(x => x.classList.remove('ativo'));
  li.classList.add('ativo');

  contatoAtivo = contato;
  ultimaMsgId = 0;
  $('mensagens').innerHTML = '';
  $('msg-erro').textContent = '';

  const subtitulo = contato.curso_tecnico ? ` (${contato.curso_tecnico})` : '';
  $('chat-cabecalho').textContent = `🐈 ${contato.nome || contato.email}${subtitulo}`;

  $('campo-msg').disabled = false;
  $('btn-enviar').disabled = false;
  $('campo-msg').focus();

  clearInterval(timerPolling);
  await buscarNovasMensagens();
  timerPolling = setInterval(buscarNovasMensagens, 2500);
}

async function buscarNovasMensagens() {
  if (!contatoAtivo) return;
  const conversa = contatoAtivo.email;
  const r = await api.get(
    `/chat/mensagens?com=${encodeURIComponent(conversa)}&depois=${ultimaMsgId}`
  );
  // se a pessoa trocou de conversa enquanto esperava, ignora a resposta antiga
  if (r.erro || !contatoAtivo || contatoAtivo.email !== conversa) return;

  (r.mensagens || []).forEach(m => {
    if (m.id <= ultimaMsgId) return; // evita mostrar a mesma mensagem duas vezes
    renderMsg(m);
    ultimaMsgId = m.id;
  });

  if (r.mensagens && r.mensagens.length > 0) {
    $('mensagens').scrollTop = $('mensagens').scrollHeight;
  }
}

function renderMsg(m) {
  const div = document.createElement('div');
  div.className = 'msg ' + (m.minha ? 'enviada' : 'recebida');

  const spanTexto = document.createElement('span');
  spanTexto.textContent = m.texto;
  div.appendChild(spanTexto);

  if (m.hora) {
    const spanHora = document.createElement('span');
    spanHora.className = 'hora';
    spanHora.textContent = m.hora;
    div.appendChild(spanHora);
  }

  $('mensagens').appendChild(div);
}

$('form-msg').addEventListener('submit', async e => {
  e.preventDefault();
  const texto = $('campo-msg').value.trim();
  if (!texto || !contatoAtivo) return;

  $('msg-erro').textContent = '';
  $('campo-msg').value = '';
  const r = await api.post('/chat/mensagens', { para: contatoAtivo.email, texto });
  if (r.erro) {
    $('msg-erro').textContent = r.erro;
    $('campo-msg').value = texto; // devolve o texto para a pessoa não perder o que escreveu
    return;
  }
  await buscarNovasMensagens();
});
