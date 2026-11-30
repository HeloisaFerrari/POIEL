/* ===== FOTO DE USUÁRIO CLICÁVEL =====
   avatarUsuario(id, nome) devolve o HTML de uma bolinha com as iniciais da pessoa,
   que leva para a página dela (usuario.html?id=...).
   Depois de colocar na página, chame carregarFotosUsuarios(): ele busca a foto de cada
   pessoa no servidor (uma vez só por pessoa) e troca as iniciais pela foto, se ela tiver. */

function iniciaisDoNome(nome) {
    const partes = String(nome || '?').trim().split(/\s+/).filter(Boolean);
    const letras = partes.length > 1 ? partes[0][0] + partes[partes.length - 1][0] : (partes[0] || '?').slice(0, 2);
    return letras.toUpperCase();
}

function avatarUsuario(id, nome, tamanho = '') {
    const nomeSeguro = String(nome || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return `<a class="avatar-usuario ${tamanho}" href="usuario.html?id=${Number(id)}" data-usuario-id="${Number(id)}"
               title="Ver perfil de ${nomeSeguro}" aria-label="Ver perfil de ${nomeSeguro}">${iniciaisDoNome(nome)}</a>`;
}

const fotosDosUsuarios = {}; // id -> Promise com a foto (ou null)

function buscarFotoUsuario(id) {
    if (!fotosDosUsuarios[id]) {
        const token = localStorage.getItem('token');
        fotosDosUsuarios[id] = fetch(`${URL_API}/usuarios/${id}?sem_livros=1`, {
            headers: { Authorization: 'Bearer ' + token }
        })
            .then((r) => (r.ok ? r.json() : null))
            .then((u) => (u && u.foto) || null)
            .catch(() => null);
    }
    return fotosDosUsuarios[id];
}

function carregarFotosUsuarios(onde = document) {
    onde.querySelectorAll('.avatar-usuario[data-usuario-id]:not([data-foto-ok])').forEach(async (el) => {
        el.dataset.fotoOk = '1';
        const foto = await buscarFotoUsuario(el.dataset.usuarioId);
        if (foto) {
            const img = document.createElement('img');
            img.src = foto;
            img.alt = '';
            el.textContent = '';
            el.appendChild(img);
        }
    });
}
