const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const pool = require('./conexaobanco');
const { ErroDeNegocio, comTransacao, responderErro } = require('./transacao');

// ===== ESQUECI A SENHA =====
// 1. A pessoa informa o e-mail (POST /esqueci-senha).
// 2. Se a conta existir, mandamos por e-mail um link com um código secreto que vale 30 minutos.
// 3. No link, ela escolhe a nova senha (POST /redefinir-senha). O código só funciona uma vez.
//
// O e-mail sai pelo Brevo (gratuito). Variáveis no Render:
//   BREVO_API_KEY   -> chave da API do Brevo
//   EMAIL_REMETENTE -> e-mail confirmado no Brevo, que aparece como remetente
//   SITE_URL        -> endereço do site no Vercel (para montar o link)
// Sem BREVO_API_KEY (no computador, por exemplo), o link aparece no terminal do servidor.

const router = express.Router();

const VALIDADE_MINUTOS = 30;
const ESPERA_ENTRE_PEDIDOS_SEGUNDOS = 60;
const SITE_URL = (process.env.SITE_URL || 'https://poiel-front-end.vercel.app').replace(/\/+$/, '');
const RESPOSTA_PADRAO = {
  mensagem: 'Se este e-mail estiver cadastrado, você vai receber um link para criar uma nova senha. Confira também a caixa de spam.'
};

// guardamos só o "resumo" (hash) do código: quem ler o banco não consegue usar o link
const resumo = (codigo) => crypto.createHash('sha256').update(codigo).digest('hex');

// a tabela é criada sozinha na primeira vez que alguém usa a recuperação de senha
let tabelaPronta = null;
function garantirTabela() {
  if (!tabelaPronta) {
    tabelaPronta = pool.query(`
      CREATE TABLE IF NOT EXISTS recuperacao_senha (
        id_recuperacao SERIAL PRIMARY KEY,
        id_usuario INTEGER NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
        codigo_hash TEXT NOT NULL UNIQUE,
        expira_em TIMESTAMPTZ NOT NULL,
        usado BOOLEAN NOT NULL DEFAULT FALSE,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`).catch((erro) => { tabelaPronta = null; throw erro; });
  }
  return tabelaPronta;
}

async function enviarEmail(para, nome, link) {
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#314938">
      <h2 style="color:#314938">Nova senha no POIEL</h2>
      <p>Oi, ${nome.replace(/[<>&"]/g, '')}!</p>
      <p>Recebemos um pedido para criar uma nova senha na sua conta do POIEL. Clique no botão abaixo:</p>
      <p style="margin:28px 0">
        <a href="${link}" style="background:#314938;color:#f4f3ee;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:bold">Criar nova senha</a>
      </p>
      <p>O link vale por ${VALIDADE_MINUTOS} minutos e só pode ser usado uma vez.</p>
      <p style="color:#4a5f5a;font-size:13px">Se não foi você que pediu, pode ignorar este e-mail: sua senha continua a mesma.</p>
    </div>`;

  if (!process.env.BREVO_API_KEY) {
    console.log(`[esqueci-senha] Sem BREVO_API_KEY: o e-mail não foi enviado. Link para ${para}: ${link}`);
    return;
  }

  const resposta = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': process.env.BREVO_API_KEY
    },
    body: JSON.stringify({
      sender: { name: 'POIEL', email: process.env.EMAIL_REMETENTE },
      to: [{ email: para, name: nome }],
      subject: 'Crie uma nova senha no POIEL',
      htmlContent: html
    })
  });
  if (!resposta.ok) {
    throw new Error(`Brevo respondeu ${resposta.status}: ${await resposta.text()}`);
  }
}

// ---------- DIAGNÓSTICO (abrir no navegador: /esqueci-senha/diagnostico) ----------
// Diz o que falta para o envio funcionar, sem mostrar nenhuma chave ou senha.
router.get('/esqueci-senha/diagnostico', async (req, res) => {
  const resultado = {
    servidor: 'ok',
    tabela: null,
    chave_brevo_configurada: Boolean(process.env.BREVO_API_KEY),
    remetente_configurado: Boolean(process.env.EMAIL_REMETENTE),
    site_url: SITE_URL,
    brevo: null
  };

  try {
    await garantirTabela();
    resultado.tabela = 'ok';
  } catch (erro) {
    resultado.tabela = 'erro: ' + erro.message;
  }

  if (!process.env.BREVO_API_KEY) {
    resultado.brevo = 'sem chave: o link só aparece no log do Render';
  } else {
    try {
      const r = await fetch('https://api.brevo.com/v3/account', {
        headers: { accept: 'application/json', 'api-key': process.env.BREVO_API_KEY }
      });
      const corpo = await r.json().catch(() => ({}));
      resultado.brevo = r.ok ? 'ok' : `erro ${r.status}: ${corpo.message || corpo.code || 'sem detalhes'}`;
    } catch (erro) {
      resultado.brevo = 'não conectou: ' + erro.message;
    }
  }

  res.json(resultado);
});

// ---------- 1. PEDIR O LINK ----------
router.post('/esqueci-senha', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ erro: 'Informe o seu e-mail' });
  }

  try {
    await garantirTabela();

    const resultado = await pool.query(
      'SELECT id_usuario, nome_completo, email FROM usuario WHERE LOWER(email) = $1',
      [email]
    );
    const usuario = resultado.rows[0];

    // a resposta é sempre a mesma: assim ninguém descobre quais e-mails têm conta
    if (!usuario) return res.json(RESPOSTA_PADRAO);

    // evita mandar vários e-mails seguidos (cliques repetidos ou alguém abusando)
    const recente = await pool.query(
      `SELECT 1 FROM recuperacao_senha
        WHERE id_usuario = $1 AND criado_em > NOW() - ($2 || ' seconds')::interval`,
      [usuario.id_usuario, ESPERA_ENTRE_PEDIDOS_SEGUNDOS]
    );
    if (recente.rows.length > 0) return res.json(RESPOSTA_PADRAO);

    const codigo = crypto.randomBytes(32).toString('hex');
    await comTransacao(async (client) => {
      // um link novo invalida os anteriores que ainda não foram usados
      await client.query(
        'UPDATE recuperacao_senha SET usado = TRUE WHERE id_usuario = $1 AND usado = FALSE',
        [usuario.id_usuario]
      );
      await client.query(
        `INSERT INTO recuperacao_senha (id_usuario, codigo_hash, expira_em)
         VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
        [usuario.id_usuario, resumo(codigo), VALIDADE_MINUTOS]
      );
    });

    const link = `${SITE_URL}/paginas_HTML/redefinirsenha.html?codigo=${codigo}`;
    await enviarEmail(usuario.email, usuario.nome_completo, link);

    res.json(RESPOSTA_PADRAO);
  } catch (erro) {
    console.error('[esqueci-senha]', erro);
    // o motivo detalhado fica no log; a mensagem diz só de que lado foi o problema
    const doEmail = /Brevo/.test(erro.message);
    res.status(500).json({
      erro: doEmail
        ? 'O serviço de e-mail recusou o envio. Avise a equipe do POIEL (detalhes no log do servidor).'
        : 'Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.'
    });
  }
});

// ---------- 2. CRIAR A NOVA SENHA ----------
router.post('/redefinir-senha', async (req, res) => {
  const codigo = String(req.body.codigo || '');
  const senha = String(req.body.senha || '');

  if (!/^[0-9a-f]{64}$/.test(codigo)) {
    return res.status(400).json({ erro: 'Link inválido. Peça um novo em "Esqueci a senha".' });
  }
  if (senha.length < 6) {
    return res.status(400).json({ erro: 'A senha precisa ter pelo menos 6 caracteres' });
  }

  try {
    await garantirTabela();
    const senhaHash = await bcrypt.hash(senha, 10);

    await comTransacao(async (client) => {
      const r = await client.query(
        `SELECT id_recuperacao, id_usuario, usado, expira_em < NOW() AS vencido
           FROM recuperacao_senha WHERE codigo_hash = $1 FOR UPDATE`,
        [resumo(codigo)]
      );
      const pedido = r.rows[0];
      if (!pedido || pedido.usado) {
        throw new ErroDeNegocio(400, 'Este link já foi usado ou não é válido. Peça um novo em "Esqueci a senha".');
      }
      if (pedido.vencido) {
        throw new ErroDeNegocio(400, `Este link venceu (vale ${VALIDADE_MINUTOS} minutos). Peça um novo em "Esqueci a senha".`);
      }

      await client.query('UPDATE usuario SET senha = $1 WHERE id_usuario = $2', [senhaHash, pedido.id_usuario]);
      await client.query('UPDATE recuperacao_senha SET usado = TRUE WHERE id_usuario = $1', [pedido.id_usuario]);
    });

    res.json({ mensagem: 'Senha alterada! Agora é só entrar com a nova senha.' });
  } catch (erro) {
    responderErro(res, erro);
  }
});

module.exports = router;
