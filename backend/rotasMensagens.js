const express = require('express');
const pool = require('./conexaobanco');
const autenticar = require('./autenticar');

// Rotas do chat. Usam o MESMO login do POIEL: o token que o /login devolve
// é conferido pelo "autenticar", e o id de quem está logado fica em req.idUsuario.
const router = express.Router();

const TAMANHO_MAXIMO = 2000; // caracteres por mensagem

// Cada conversa entre duas pessoas tem uma sala com número fixo:
// menor id * 1.000.000 + maior id. Ex.: usuários 3 e 52 → sala 3000052.
function gerarIdSala(idA, idB) {
  const menor = Math.min(Number(idA), Number(idB));
  const maior = Math.max(Number(idA), Number(idB));
  return menor * 1000000 + maior;
}

// A partir do número da sala, descobre quem é a outra pessoa da conversa
function outroDaSala(idSala, meuId) {
  const num = Number(idSala);
  const id1 = Math.floor(num / 1000000);
  const id2 = num % 1000000;
  if (id1 === Number(meuId)) return id2;
  if (id2 === Number(meuId)) return id1;
  return null;
}

// Cria a sala na tabela chat_rooms se ela ainda não existir
async function garantirSala(idSala) {
  const existe = await pool.query(
    'SELECT 1 FROM public.chat_rooms WHERE idchat_rooms = $1 LIMIT 1',
    [idSala]
  );
  if (existe.rowCount === 0) {
    await pool.query(
      `INSERT INTO public.chat_rooms (idchat_rooms, created_at)
       OVERRIDING SYSTEM VALUE
       VALUES ($1, CURRENT_DATE)
       ON CONFLICT DO NOTHING`,
      [idSala]
    );
  }
}

async function buscarUsuarioPorEmail(email) {
  const resultado = await pool.query(
    `SELECT id_usuario, nome_completo, email, curso_tecnico, modulo
       FROM public.usuario
      WHERE LOWER(email) = $1`,
    [String(email || '').trim().toLowerCase()]
  );
  return resultado.rows[0];
}

// ---------- CONTATOS ----------
// Contatos = quem já tem sala de conversa comigo + com quem eu tenho troca de livro
router.get('/chat/contatos', autenticar, async (req, res) => {
  const eu = req.idUsuario;
  try {
    const ids = new Set();

    const salas = await pool.query(
      `SELECT idchat_rooms FROM public.chat_rooms
        WHERE FLOOR(idchat_rooms / 1000000) = $1 OR (idchat_rooms % 1000000) = $1`,
      [eu]
    );
    for (const s of salas.rows) {
      const outro = outroDaSala(s.idchat_rooms, eu);
      if (outro && outro !== eu) ids.add(outro);
    }

    const trocas = await pool.query(
      `SELECT DISTINCT
         CASE WHEN t.id_solicitante = $1 THEN l.id_usuario ELSE t.id_solicitante END AS outro
         FROM public.troca t
         JOIN public.livro l ON l.id_livro = t.id_livro_desejado
        WHERE t.id_solicitante = $1 OR l.id_usuario = $1`,
      [eu]
    );
    for (const t of trocas.rows) {
      if (t.outro && t.outro !== eu) ids.add(t.outro);
    }

    if (ids.size === 0) return res.json({ contatos: [] });

    const usuarios = await pool.query(
      `SELECT id_usuario AS id, nome_completo AS nome, email, curso_tecnico, modulo
         FROM public.usuario
        WHERE id_usuario = ANY($1::int[])
        ORDER BY nome_completo`,
      [Array.from(ids)]
    );

    // última mensagem de cada conversa, para mostrar a prévia na lista
    const salasDosContatos = usuarios.rows.map(u => gerarIdSala(eu, u.id));
    const ultimas = await pool.query(
      `SELECT DISTINCT ON (chat_rooms) chat_rooms, idmessage, idsender, content
         FROM public.messages
        WHERE chat_rooms = ANY($1::bigint[])
          AND ("delete" IS NULL OR "delete" = 0)
        ORDER BY chat_rooms, idmessage DESC`,
      [salasDosContatos]
    );
    const ultimaPorSala = new Map(ultimas.rows.map(m => [Number(m.chat_rooms), m]));

    const contatos = usuarios.rows.map(u => {
      const ultima = ultimaPorSala.get(gerarIdSala(eu, u.id));
      return {
        ...u,
        ultima_mensagem: ultima ? ultima.content : null,
        ultima_minha: ultima ? ultima.idsender === eu : false,
        ultima_id: ultima ? Number(ultima.idmessage) : 0
      };
    });
    // conversas com mensagem mais recente primeiro; as sem mensagem ficam no fim, por nome
    contatos.sort((a, b) => b.ultima_id - a.ultima_id);

    res.json({ contatos });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao carregar os contatos' });
  }
});

// Adiciona um contato pelo e-mail (cria a sala da conversa)
router.post('/chat/contatos', autenticar, async (req, res) => {
  try {
    const contato = await buscarUsuarioPorEmail(req.body.email);
    if (!contato) {
      return res.status(404).json({ erro: 'Nenhum usuário encontrado com esse e-mail' });
    }
    if (contato.id_usuario === req.idUsuario) {
      return res.status(400).json({ erro: 'Esse e-mail é o seu!' });
    }

    await garantirSala(gerarIdSala(req.idUsuario, contato.id_usuario));

    res.json({
      id: contato.id_usuario,
      nome: contato.nome_completo,
      email: contato.email,
      curso_tecnico: contato.curso_tecnico,
      modulo: contato.modulo
    });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao adicionar o contato' });
  }
});

// ---------- MENSAGENS ----------
// Busca as mensagens da conversa com "com" (e-mail), só as mais novas que "depois" (id)
router.get('/chat/mensagens', autenticar, async (req, res) => {
  const depois = Number(req.query.depois) || 0;
  try {
    const outro = await buscarUsuarioPorEmail(req.query.com);
    if (!outro) return res.status(404).json({ erro: 'Contato não encontrado' });

    const idSala = gerarIdSala(req.idUsuario, outro.id_usuario);
    const resultado = await pool.query(
      `SELECT m.idmessage, m.idsender, m.content, c.created_at
         FROM public.messages m
         LEFT JOIN public.chat_rooms c ON c.idchat_rooms = m.chat_rooms
        WHERE m.chat_rooms = $1
          AND (m."delete" IS NULL OR m."delete" = 0)
          AND m.idmessage > $2
        ORDER BY m.idmessage`,
      [idSala, depois]
    );

    res.json({
      mensagens: resultado.rows.map(m => ({
        id: Number(m.idmessage),
        minha: m.idsender === req.idUsuario,
        texto: m.content,
        hora: m.created_at ? new Date(m.created_at).toLocaleDateString('pt-BR') : ''
      }))
    });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao carregar as mensagens' });
  }
});

// Envia uma mensagem para "para" (e-mail)
router.post('/chat/mensagens', autenticar, async (req, res) => {
  const texto = String(req.body.texto || '').trim();
  if (!texto) return res.status(400).json({ erro: 'A mensagem não pode estar vazia' });
  if (texto.length > TAMANHO_MAXIMO) {
    return res.status(400).json({ erro: `A mensagem pode ter no máximo ${TAMANHO_MAXIMO} caracteres` });
  }

  try {
    const outro = await buscarUsuarioPorEmail(req.body.para);
    if (!outro) return res.status(404).json({ erro: 'Contato não encontrado' });
    if (outro.id_usuario === req.idUsuario) {
      return res.status(400).json({ erro: 'Você não pode mandar mensagem para si mesmo' });
    }

    const idSala = gerarIdSala(req.idUsuario, outro.id_usuario);
    await garantirSala(idSala);

    const resultado = await pool.query(
      `INSERT INTO public.messages (content, "delete", chat_rooms, idsender)
       VALUES ($1, 0, $2, $3)
       RETURNING idmessage`,
      [texto, idSala, req.idUsuario]
    );
    res.status(201).json({ id: Number(resultado.rows[0].idmessage) });
  } catch (erro) {
    console.error(erro);
    res.status(500).json({ erro: 'Erro ao enviar a mensagem' });
  }
});

module.exports = router;
