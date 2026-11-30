// ============================================================
// POIEL — Chat
// Usa o mesmo login do resto do site: o token e o usuário que o login.js
// guarda no localStorage. URL_API vem do global.js.
// ============================================================

const token = localStorage.getItem('token');
const usuarioAtual = JSON.parse(localStorage.getItem('usuario') || 'null');

// Sem login, não tem chat: vai para a tela de login
if (!token || !usuarioAtual) {
  window.location.href = 'cadastroLogin.html';
}

const THEME_KEY = 'poiel-chat-tema';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const EMOJIS = ['😀','😂','😍','👍','🙏','🎉','❤️','😎','🤔','👏','🔥','😅','🙌','📚','📖','✨'];

let contatos = [];        // [{ id, nome, email, curso_tecnico, modulo, ultima_mensagem, ultima_minha }]
let ativo = null;         // e-mail do contato com a conversa aberta
let ultimaMsgId = 0;
let timerConversa = null;
let enviando = false;

const $ = id => document.getElementById(id);
const app = $('app');
const convList = $('convList');
const messagesEl = $('messages');
const inputEl = $('input');
const sendBtn = $('sendBtn');
const themeBtn = $('themeBtn');

// ============================================================
// 1. CONVERSA COM O SERVIDOR
// ============================================================
function sessaoExpirada() {
  clearInterval(timerConversa);
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  window.location.href = 'cadastroLogin.html';
}

async function chamarApi(rota, opcoes = {}) {
  try {
    const resposta = await fetch(`${URL_API}${rota}`, {
      ...opcoes,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }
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
// 2. AJUDANTES
// ============================================================
function normEmail(s) { return String(s || '').trim().toLowerCase(); }
function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
function corDe(email) { return 'hsl(' + (hashStr(email) % 360) + ',45%,40%)'; }
function iniciais(nome, email) {
  const base = nome && nome.trim() ? nome.trim() : String(email || '?').split('@')[0];
  const partes = base.split(/[\s._-]+/).filter(Boolean);
  // primeira letra do primeiro e do último nome: "Sofia Miotto" → "SM"
  const letras = partes.length > 1 ? partes[0][0] + partes[partes.length - 1][0] : partes[0].slice(0, 2);
  return letras.toUpperCase() || '?';
}
function pintarAvatar(el, nome, email) {
  el.style.background = corDe(email);
  el.textContent = iniciais(nome, email);
}
function contatoAtivo() { return contatos.find(c => c.email === ativo); }

// ============================================================
// 3. LISTA DE CONVERSAS
// ============================================================
async function carregarContatos() {
  const r = await api.get('/chat/contatos');
  if (r.erro) {
    if (!contatos.length) {
      convList.innerHTML = '';
      const li = document.createElement('li');
      li.className = 'sb-empty';
      li.textContent = r.erro;
      convList.append(li);
    }
    return;
  }
  contatos = r.contatos || [];
  renderConversas();
}

function renderConversas() {
  const q = normEmail($('searchInput').value);
  convList.innerHTML = '';

  if (!contatos.length) {
    const li = document.createElement('li');
    li.className = 'sb-empty';
    li.textContent = 'Nenhuma conversa ainda. Clique em + para falar com alguém pelo e-mail. Quem tem troca de livro com você aparece aqui sozinho.';
    convList.append(li);
    return;
  }

  contatos
    .filter(c => !q || (c.nome || '').toLowerCase().includes(q) || c.email.includes(q))
    .forEach(c => {
      const li = document.createElement('li');
      li.className = 'conv' + (c.email === ativo ? ' active' : '');
      li.tabIndex = 0;

      const av = document.createElement('span');
      av.className = 'avatar';
      pintarAvatar(av, c.nome, c.email);

      const corpo = document.createElement('div');
      corpo.className = 'conv-body';
      const nome = document.createElement('span');
      nome.className = 'conv-name';
      nome.textContent = c.nome || c.email;
      const prev = document.createElement('span');
      prev.className = 'conv-prev';
      prev.textContent = c.ultima_mensagem
        ? (c.ultima_minha ? 'Você: ' : '') + c.ultima_mensagem
        : (c.curso_tecnico ? `${c.curso_tecnico} • ${c.modulo || ''}` : 'Nenhuma mensagem');

      corpo.append(nome, prev);
      li.append(av, corpo);
      li.addEventListener('click', () => abrirConversa(c.email));
      li.addEventListener('keydown', e => { if (e.key === 'Enter') abrirConversa(c.email); });
      convList.append(li);
    });
}

$('searchInput').addEventListener('input', renderConversas);

// ============================================================
// 4. CONVERSA ABERTA (busca mensagens novas a cada 2,5 s)
// ============================================================
async function abrirConversa(email) {
  ativo = email;
  ultimaMsgId = 0;
  const c = contatoAtivo();

  $('emptyState').hidden = true;
  $('chatArea').hidden = false;
  app.classList.add('chat-open');

  // foto e nome no topo da conversa levam para a página da pessoa
  const linkPerfil = 'usuario.html?id=' + Number(c.id);
  pintarAvatar($('peerAvatar'), c.nome, c.email);
  $('peerAvatar').href = linkPerfil;
  $('peerAvatar').setAttribute('aria-label', 'Ver perfil de ' + (c.nome || c.email));
  $('peerName').href = linkPerfil;
  $('peerName').textContent = c.nome || c.email;
  buscarFotoUsuario(c.id).then((foto) => {
    if (!foto || ativo !== c.email) return;
    const img = document.createElement('img');
    img.src = foto;
    img.alt = '';
    $('peerAvatar').replaceChildren(img);
  });
  $('peerStatus').textContent = c.curso_tecnico ? `${c.curso_tecnico} • ${c.modulo || ''}` : c.email;
  messagesEl.innerHTML = '';
  mostrarAjuda();
  renderConversas();

  clearInterval(timerConversa);
  await buscarNovasMensagens();
  timerConversa = setInterval(buscarNovasMensagens, 2500);
  inputEl.focus();
}

async function buscarNovasMensagens() {
  if (!ativo) return;
  const conversa = ativo;
  const r = await api.get(`/chat/mensagens?com=${encodeURIComponent(conversa)}&depois=${ultimaMsgId}`);
  // se a pessoa trocou de conversa enquanto esperava, ignora a resposta antiga
  if (r.erro || ativo !== conversa) return;

  const novas = (r.mensagens || []).filter(m => m.id > ultimaMsgId);
  if (ultimaMsgId === 0 && novas.length === 0 && !messagesEl.children.length) {
    const vazio = document.createElement('div');
    vazio.className = 'messages-vazio';
    vazio.textContent = 'Nenhuma mensagem ainda. Diga oi! 👋';
    messagesEl.append(vazio);
    return;
  }
  if (!novas.length) return;

  const vazio = messagesEl.querySelector('.messages-vazio');
  if (vazio) vazio.remove();

  novas.forEach(m => {
    const row = document.createElement('div');
    row.className = 'bubble-row' + (m.minha ? ' out' : '');
    const bub = document.createElement('div');
    bub.className = 'bubble';
    bub.textContent = m.texto; // textContent: nunca innerHTML com texto de usuário
    row.append(bub);
    messagesEl.append(row);
    ultimaMsgId = m.id;
  });
  messagesEl.scrollTop = messagesEl.scrollHeight;

  // atualiza a prévia da última mensagem na lista
  const ultima = novas[novas.length - 1];
  const c = contatoAtivo();
  if (c) { c.ultima_mensagem = ultima.texto; c.ultima_minha = ultima.minha; renderConversas(); }
}

$('backBtn').addEventListener('click', () => app.classList.remove('chat-open'));

// ============================================================
// 5. ENVIAR MENSAGEM
// ============================================================
function mostrarAjuda(erro) {
  const ajuda = $('composerHelp');
  ajuda.textContent = erro || 'Enter envia · Shift+Enter quebra a linha';
  ajuda.classList.toggle('erro', !!erro);
}

async function enviar() {
  const texto = inputEl.value.trim();
  if (!texto || !ativo || enviando) return;

  enviando = true;
  sendBtn.disabled = true;
  mostrarAjuda();
  const r = await api.post('/chat/mensagens', { para: ativo, texto });
  enviando = false;
  sendBtn.disabled = false;

  if (r.erro) {
    mostrarAjuda(r.erro); // o texto continua na caixa para a pessoa não perder o que escreveu
    return;
  }
  inputEl.value = '';
  inputEl.style.height = 'auto';
  await buscarNovasMensagens();
  inputEl.focus();
}

inputEl.addEventListener('input', () => {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + 'px';
});
inputEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); }
});
sendBtn.addEventListener('click', enviar);

// Emojis
const emojiPanel = $('emojiPanel');
EMOJIS.forEach(em => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = em;
  b.setAttribute('aria-label', 'Inserir ' + em);
  b.addEventListener('click', () => {
    const s = inputEl.selectionStart, f = inputEl.selectionEnd;
    inputEl.value = inputEl.value.slice(0, s) + em + inputEl.value.slice(f);
    inputEl.focus();
    inputEl.setSelectionRange(s + em.length, s + em.length);
    emojiPanel.classList.remove('open');
  });
  emojiPanel.append(b);
});
$('emojiBtn').addEventListener('click', () => emojiPanel.classList.toggle('open'));

// ============================================================
// 6. NOVA CONVERSA (pelo e-mail de alguém cadastrado)
// ============================================================
const modal = $('newChatModal');
const newEmail = $('newEmail');
const newSubmit = $('newSubmit');
const emailError = $('emailError');

function abrirModal() {
  modal.classList.add('open');
  newEmail.value = '';
  emailError.textContent = '';
  newSubmit.disabled = true;
  setTimeout(() => newEmail.focus(), 0);
}
function fecharModal() { modal.classList.remove('open'); }

function validarEmail() {
  const e = normEmail(newEmail.value);
  if (!e) return '';
  if (!EMAIL_RE.test(e)) return 'E-mail inválido';
  if (e === normEmail(usuarioAtual.email)) return 'Esse e-mail é o seu!';
  return null; // ok
}
newEmail.addEventListener('input', () => {
  const erro = validarEmail();
  newSubmit.disabled = erro !== null;
  emailError.textContent = erro || '';
});
$('newChatBtn').addEventListener('click', abrirModal);
$('newCancel').addEventListener('click', fecharModal);
modal.addEventListener('click', e => { if (e.target === modal) fecharModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')) fecharModal(); });

$('newChatForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (validarEmail() !== null) return;
  const email = normEmail(newEmail.value);

  // já é contato: só abre a conversa
  if (contatos.some(c => c.email === email)) { fecharModal(); abrirConversa(email); return; }

  newSubmit.disabled = true;
  const r = await api.post('/chat/contatos', { email });
  if (r.erro) {
    emailError.textContent = r.erro;
    newSubmit.disabled = false;
    return;
  }
  fecharModal();
  await carregarContatos();
  abrirConversa(normEmail(r.email));
});

// ============================================================
// 7. TEMA CLARO / ESCURO
// ============================================================
function aplicarTema(t) {
  document.documentElement.setAttribute('data-theme', t);
  themeBtn.textContent = t === 'dark' ? '☀' : '◐';
  try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
}
themeBtn.addEventListener('click', () => {
  aplicarTema(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});
let temaSalvo = null;
try { temaSalvo = localStorage.getItem(THEME_KEY); } catch (e) {}
aplicarTema(temaSalvo === 'dark' ? 'dark' : 'light');

// ============================================================
// 8. INÍCIO
// ============================================================
if (token && usuarioAtual) {
  app.hidden = false;
  $('meName').textContent = usuarioAtual.nome || usuarioAtual.email;
  $('meEmail').textContent = usuarioAtual.email || '';
  pintarAvatar($('meAvatar'), usuarioAtual.nome, usuarioAtual.email || '');
  carregarContatos().then(abrirConversaDoLink);
  setInterval(carregarContatos, 15000); // novas conversas aparecem sozinhas
}

// chat.html?com=email ou chat.html?id=123: já abre (e cria, se precisar) a conversa com essa pessoa.
// É assim que o botão "Conversar no chat" da página de uma pessoa e o "Abrir chat" das trocas chegam aqui.
async function abrirConversaDoLink() {
  const params = new URLSearchParams(location.search);
  let email = normEmail(params.get('com'));
  const id = Number(params.get('id'));
  if (!email && !id) return;
  history.replaceState(null, '', location.pathname); // tira o ?... do endereço

  if (!email) {
    const pessoa = await api.get(`/usuarios/${id}?sem_livros=1`);
    if (pessoa.erro || pessoa.eu) return;
    email = normEmail(pessoa.email);
  }
  if (!email || email === normEmail(usuarioAtual.email)) return;

  if (!contatos.some(c => c.email === email)) {
    const r = await api.post('/chat/contatos', { email });
    if (r.erro) { mostrarAjuda(r.erro); return; }
    await carregarContatos();
  }
  if (contatos.some(c => c.email === email)) abrirConversa(email);
}
