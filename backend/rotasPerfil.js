const express = require('express');
const pool = require('./conexaobanco');
const autenticar = require('./autenticar');
const { buscarPerfil } = require('./perfil');

const router = express.Router();

// mesmos módulos do formulário de cadastro
const MODULOS = ['1º módulo', '2º módulo', '3º módulo', '4º módulo', '5º módulo', '6º módulo', '7º módulo', '8º módulo'];

// a foto chega como texto (base64): conferimos o formato e o tamanho
function fotoValida(texto) {
  return (
    typeof texto === 'string' &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(texto) &&
    texto.length <= 400000
  );
}

// ---------- VER PERFIL (perfilusuario.html) ----------
router.get('/perfil', autenticar, async (req, res) => {
  try {
    const perfil = await buscarPerfil(req.idUsuario);
    if (!perfil) {
      return res.status(404).json({ erro: 'Usuário não encontrado' });
    }
    res.json(perfil); // a senha nunca é enviada
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao buscar o perfil' });
  }
});

// ---------- PERFIL DE OUTRA PESSOA (usuario.html?id=...) ----------
// Mostra só o que é público dentro do POIEL: nome, e-mail, curso, módulo, bio, foto, nota e livros.
// Com ?sem_livros=1 devolve só os dados da pessoa (usado para mostrar a foto em cards e no chat).
router.get('/usuarios/:id', autenticar, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ erro: 'Usuário inválido' });
  }

  try {
    const pessoa = await pool.query(
      `SELECT u.id_usuario, u.nome_completo, u.email, u.curso_tecnico, u.modulo, u.bio, u.foto, u.avaliacao,
              (SELECT COUNT(*)::int FROM avaliacao_troca a WHERE a.id_avaliado = u.id_usuario) AS qtd_avaliacoes
         FROM usuario u
        WHERE u.id_usuario = $1`,
      [id]
    );
    if (pessoa.rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado' });
    }

    const resposta = { ...pessoa.rows[0], eu: id === req.idUsuario };

    if (req.query.sem_livros !== '1') {
      // livros que ainda estão na estante da pessoa (os já trocados não aparecem)
      const livros = await pool.query(
        `SELECT id_livro, titulo, autor, genero, estado_conservacao, capa_url, status
           FROM livro
          WHERE id_usuario = $1 AND status IN ('disponivel', 'em_negociacao')
          ORDER BY (status = 'disponivel') DESC, data_cadastro DESC`,
        [id]
      );
      resposta.livros = livros.rows;
    }

    res.json(resposta);
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao buscar o usuário' });
  }
});

// ---------- EDITAR PERFIL ----------
// só dá para mudar módulo, bio e foto. Nome, e-mail, matrícula e curso ficam como estão.
router.put('/perfil', autenticar, async (req, res) => {
  const { modulo, bio, alterarFoto, foto } = req.body;

  if (!MODULOS.includes(modulo)) {
    return res.status(400).json({ erro: 'Módulo inválido' });
  }

  const bioLimpa = typeof bio === 'string' ? bio.trim() : '';
  if (bioLimpa.length > 200) {
    return res.status(400).json({ erro: 'A bio pode ter no máximo 200 caracteres' });
  }

  const mudouFoto = alterarFoto === true;
  if (mudouFoto && foto !== null && !fotoValida(foto)) {
    return res.status(400).json({ erro: 'Foto inválida ou grande demais' });
  }

  try {
    // se alterarFoto for falso, a foto que já está salva continua igual
    const resultado = await pool.query(
      `UPDATE usuario
          SET modulo = $1,
              bio = $2,
              foto = CASE WHEN $3::boolean THEN $4::text ELSE foto END
        WHERE id_usuario = $5
        RETURNING modulo, bio, foto`,
      [modulo, bioLimpa || null, mudouFoto, mudouFoto ? foto : null, req.idUsuario]
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado' });
    }
    res.json(resultado.rows[0]);
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao salvar o perfil' });
  }
});

module.exports = router;