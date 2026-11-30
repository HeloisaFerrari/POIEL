/* ===== PÁGINA DE OUTRA PESSOA (usuario.html?id=...) =====
   Mostra nome, e-mail, curso, módulo e os livros da pessoa,
   e um botão que já abre o chat com ela. URL_API vem do global.js. */

const token = localStorage.getItem('token');
const usuarioAtual = JSON.parse(localStorage.getItem('usuario') || 'null');
const idPessoa = Number(new URLSearchParams(location.search).get('id'));
const $ = (id) => document.getElementById(id);

// sem login, volta para a tela de login
if (!token || !usuarioAtual) {
    window.location.href = 'cadastroLogin.html';
}

function mostrarEstado(texto) {
    $('estado').textContent = texto;
    $('estado').hidden = false;
    $('conteudo').hidden = true;
}

async function chamarApi(rota, opcoes = {}) {
    const resposta = await fetch(`${URL_API}${rota}`, {
        ...opcoes,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }
    });
    if (resposta.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('usuario');
        window.location.href = 'cadastroLogin.html';
        throw new Error('sem login');
    }
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(dados.erro || 'Erro no servidor');
    return dados;
}

function iniciais(nome) {
    const partes = String(nome || '?').trim().split(/\s+/).filter(Boolean);
    return (partes.length > 1 ? partes[0][0] + partes[partes.length - 1][0] : (partes[0] || '?').slice(0, 2)).toUpperCase();
}

function estrelas(nota, qtd) {
    if (!qtd) return '☆☆☆☆☆ Ainda sem avaliações';
    const n = Number(nota) || 0;
    const cheias = Math.round(n);
    return `${'★'.repeat(cheias)}${'☆'.repeat(5 - cheias)} ${n.toFixed(1).replace('.', ',')} · ${qtd} ${qtd === 1 ? 'avaliação' : 'avaliações'}`;
}

// cria um elemento com texto (sem innerHTML: o texto vem de outras pessoas)
function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
}

function desenharLivro(l) {
    const card = el('article', 'usuario-livro');

    const capaArea = el('div', 'usuario-livro-capa');
    if (l.capa_url) {
        const img = document.createElement('img');
        img.src = l.capa_url;
        img.alt = 'Capa do livro ' + l.titulo;
        img.loading = 'lazy';
        capaArea.appendChild(img);
    } else {
        capaArea.appendChild(el('div', 'usuario-livro-sem-capa', l.titulo));
    }
    if (l.status === 'em_negociacao') capaArea.appendChild(el('span', 'usuario-livro-selo', 'Em negociação'));

    const corpo = el('div', 'usuario-livro-corpo');
    corpo.appendChild(el('h3', null, l.titulo));
    corpo.appendChild(el('p', 'usuario-livro-autor', l.autor));
    const etiquetas = el('div', 'usuario-etiquetas');
    if (l.genero) etiquetas.appendChild(el('span', 'usuario-etiqueta', l.genero));
    if (l.estado_conservacao) etiquetas.appendChild(el('span', 'usuario-etiqueta', l.estado_conservacao));
    corpo.appendChild(etiquetas);

    card.append(capaArea, corpo);
    return card;
}

function desenhar(p) {
    document.title = `${p.nome_completo} | POIEL`;

    const avatar = $('avatar');
    if (p.foto) {
        const img = document.createElement('img');
        img.src = p.foto;
        img.alt = '';
        avatar.appendChild(img);
    } else {
        avatar.textContent = iniciais(p.nome_completo);
    }

    $('nome').textContent = p.nome_completo;
    $('email').textContent = p.email;
    $('email').href = 'mailto:' + p.email;
    $('curso').textContent = p.curso_tecnico || '—';
    $('modulo').textContent = p.modulo || '—';
    $('nota').textContent = estrelas(p.avaliacao, p.qtd_avaliacoes);
    if (p.bio) {
        $('bio').textContent = `"${p.bio}"`;
        $('bio').hidden = false;
    }

    // na própria página não faz sentido conversar consigo mesmo
    if (p.eu) {
        $('btn-chat').hidden = true;
        $('btn-meu-perfil').hidden = false;
        $('sem-livros').textContent = 'Você ainda não tem livros disponíveis para troca.';
    }

    const primeiroNome = String(p.nome_completo).split(' ')[0];
    $('titulo-livros').textContent = `Livros de ${primeiroNome} (${p.livros.length})`;
    $('livros').replaceChildren(...p.livros.map(desenharLivro));
    $('sem-livros').hidden = p.livros.length > 0;

    $('estado').hidden = true;
    $('conteudo').hidden = false;
}

// "Conversar no chat": adiciona a pessoa aos contatos e abre a conversa
async function conversar(email) {
    const botao = $('btn-chat');
    botao.disabled = true;
    $('msg-chat').textContent = 'Abrindo o chat...';
    try {
        await chamarApi('/chat/contatos', { method: 'POST', body: JSON.stringify({ email }) });
        window.location.href = 'chat.html?com=' + encodeURIComponent(email);
    } catch (erro) {
        $('msg-chat').textContent = erro.message;
        botao.disabled = false;
    }
}

async function iniciar() {
    if (!Number.isInteger(idPessoa) || idPessoa <= 0) {
        mostrarEstado('Perfil não encontrado.');
        return;
    }
    try {
        const pessoa = await chamarApi(`/usuarios/${idPessoa}`);
        desenhar(pessoa);
        $('btn-chat').addEventListener('click', () => conversar(pessoa.email));
    } catch (erro) {
        if (erro.message !== 'sem login') mostrarEstado(erro.message === 'Usuário não encontrado' ? 'Perfil não encontrado.' : 'Não foi possível carregar o perfil. Tente de novo em instantes.');
    }
}

if (token && usuarioAtual) iniciar();

// "Voltar" volta para a página de onde a pessoa veio (ou para a Principal, se abriu direto)
$('voltar').addEventListener('click', (e) => {
    if (document.referrer && new URL(document.referrer).origin === location.origin) {
        e.preventDefault();
        history.back();
    }
});
