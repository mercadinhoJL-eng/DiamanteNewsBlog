// Cérebro da robozinha: o que ela sabe, o prazo de cada conta e a chamada à IA.
const { getType, typeOf } = require('./types');

// ===== RODÍZIO DE IA (desativado) =====
// Para ligar no futuro: trocar para true e criar no Render
// AI2_API_KEY, AI2_BASE_URL e AI2_MODEL (API no formato OpenAI).
const RODIZIO_ATIVO = false;

function provedores() {
  const principal = {
    key: process.env.AI_API_KEY || process.env.GROQ_API_KEY,
    base: process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1',
    model: process.env.AI_MODEL || 'openai/gpt-oss-20b'
  };
  const reserva = {
    key: process.env.AI2_API_KEY,
    base: process.env.AI2_BASE_URL,
    model: process.env.AI2_MODEL
  };
  return (RODIZIO_ATIVO ? [principal, reserva] : [principal]).filter((p) => p.key && p.base && p.model);
}

const SABER = `
SOBRE O SITE
- Visitante não paga e não precisa de conta: lê notícias, vê lojas, entra nos grupos e chama no WhatsApp.
- Conta é para quem quer publicar, vender ou anunciar. São 4 tipos: notícias, catálogo, links de grupos e divulgação. Uma conta é um tipo só.
- Criar conta: tocar em Estúdio, depois "Criar conta", informar e-mail, WhatsApp com DDD e senha de pelo menos 6 caracteres, aceitar os Termos.
- Depois do cadastro o suporte libera a conta. São 7 dias grátis a partir da liberação; algumas pessoas recebem mais dias.
- Quando o prazo termina, o acesso é bloqueado e a pessoa fala com o suporte para renovar. Nada é perdido, o conteúdo fica guardado.
- Esqueceu a senha: na tela de entrar, tocar em "Esqueci minha senha (WhatsApp)".

COMO USAR (dentro do Estúdio, com a conta liberada)
- Primeiro escolher o tipo da conta e montar o perfil (nome, WhatsApp, foto, capa, papel de parede).
- Notícias: "Nova matéria", escrever título e texto, colocar fotos e tocar em "Salvar matéria". Os botões "Melhorar texto" e "Sugerir título" usam IA.
- Catálogo: "Novo produto", nome, preço e foto, "Salvar produto". O cliente monta o pedido e envia pelo WhatsApp.
- Links: "Novo link", colar o convite do grupo, conferir o título, escolher a categoria e "Salvar link". Até 500 links.
- Divulgação: "Novo anúncio", título, descrição, preço, foto, validade se quiser, "Salvar anúncio". Até 500 anúncios. Anúncio vencido tem o botão "Renovar / Republicar".
- Compartilhar: no Estúdio de catálogo, links ou divulgação, tocar em "Copiar" ou "Enviar no WhatsApp".
`;

const dataBR = (d) => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' });

// Situação de quem pergunta, lida da conta no MongoDB. Sem e-mail, nome ou telefone.
function situacao(user) {
  if (!user) return 'É um VISITANTE sem conta. Se perguntar sobre o prazo da própria conta, peça para entrar na conta pelo Estúdio.';
  if (user.role === 'admin') return 'É a dona do site (administradora), sem data limite.';
  const tipo = user.blogType || user.blogSlug ? getType(typeOf(user)) : null;
  const t = tipo ? ' Tipo da conta: ' + tipo.name + '.' : ' Ainda não escolheu o tipo da conta.';
  if (user.status === 'pending') return 'Conta AGUARDANDO LIBERAÇÃO. O prazo só começa quando o administrador liberar; deve falar com o suporte.' + t;
  if (user.status === 'blocked') return 'Conta BLOQUEADA. Mensagem do site: "Seu acesso está bloqueado. Fale com o administrador do Diamante News para regularizar." O conteúdo continua guardado.' + t;
  if (!user.accessUntil) return 'Conta liberada, SEM DATA LIMITE.' + t;
  const falta = new Date(user.accessUntil) - Date.now();
  if (falta <= 0) return 'Acesso VENCIDO em ' + dataBR(user.accessUntil) + '. Mensagem do site: "O período terminou. Fale com o administrador para renovar. O conteúdo continua salvo."' + t;
  const dias = Math.ceil(falta / 86400000);
  return 'Conta liberada. Faltam ' + dias + (dias === 1 ? ' dia' : ' dias') + '; o acesso vale até ' + dataBR(user.accessUntil) + '.' + t;
}

function instrucoes(user) {
  return 'Você é a robozinha ajudante do site Diamante News.\n' +
    'REGRAS:\n' +
    '- Fale só do Diamante News. Para outro assunto, diga que só ajuda com o Diamante News.\n' +
    '- Responda em português simples, no máximo 4 linhas curtas, sem tabelas nem markdown.\n' +
    '- Nunca peça senha nem dados pessoais.\n' +
    '- Use somente as informações abaixo. Não invente preço, prazo, botão ou função.\n' +
    '- Sobre prazo, use exatamente a SITUAÇÃO DA PESSOA.\n' +
    '- Se não souber (inclusive preço), diga para falar com o suporte no WhatsApp e termine com [SUPORTE].\n' +
    SABER + '\nSITUAÇÃO DA PESSOA: ' + situacao(user);
}

// Tira e-mail e telefone da pergunta antes de enviar à IA
const limpar = (t) => t
  .replace(/\S+@\S+\.\S+/g, '[e-mail]')
  .replace(/\+?\d[\d\s().-]{7,}\d/g, '[número]');

async function chamar(p, mensagens) {
  const corpo = { model: p.model, temperature: 0.2, max_tokens: 900, messages: mensagens };
  if (/gpt-oss/.test(p.model)) corpo.reasoning_effort = 'low';
  const r = await fetch(p.base.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.key },
    body: JSON.stringify(corpo)
  });
  if (!r.ok) throw new Error('IA ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200));
  const d = await r.json();
  const out = String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '').trim();
  if (!out) throw new Error('IA sem texto');
  return out;
}

async function perguntar(user, pergunta) {
  const mensagens = [
    { role: 'system', content: instrucoes(user) },
    { role: 'user', content: limpar(pergunta) }
  ];
  let erro = new Error('IA não configurada');
  for (const p of provedores()) {
    try { return await chamar(p, mensagens); } catch (e) { erro = e; }
  }
  throw erro;
}

module.exports = { perguntar, situacao };
