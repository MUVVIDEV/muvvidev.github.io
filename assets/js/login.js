import { login, session, loadConfig, loginWithGoogle } from './core/auth.js';
import { createPublicador } from './core/publicador.js';

// Para onde ir depois de entrar: ?next=<caminho relativo dentro do site>. Qualquer outra coisa (URL, //, :, ..) é ignorada
// (senão viraria redirecionamento aberto). Sem next: a home do blog.
const nextUrl = (() => {
  const n = new URLSearchParams(location.search).get('next') || '';
  return /^[a-z0-9][a-z0-9._\/-]*(\?[a-z0-9=&._-]*)?(#[a-z0-9_-]*)?$/i.test(n) && !n.includes('..') && !n.includes('//') ? n : 'index.html';
})();

// Com back do MUVVI (config.json › "backend") o login vale lá, não na sessão local do ArtAtk: não pula a tela.
if (session() && !(await loadConfig().catch(() => ({}))).backend) location.replace(nextUrl);

const form = document.getElementById('form'), err = document.getElementById('err'), go = document.getElementById('go');
const note = document.getElementById('g-note'), gbtn = document.getElementById('g-btn');

// ---- usuário e senha ----
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  go.disabled = true; go.textContent = 'Entrando…';
  try {
    await login(form.u.value, form.p.value);
    location.href = nextUrl;
  } catch (ex) {
    err.textContent = ex.message;
    go.disabled = false; go.textContent = 'Entrar';
  }
});

// ---- Entrar com Google ----
const G_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.1 5.3-4.6 7l7.2 5.6c4.3-4 6.8-9.9 6.8-17.1z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.6 2.2-8.7 2.2-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
const placeholder = (msg) => {
  gbtn.innerHTML = `<div class="gdisabled" aria-disabled="true">${G_ICON}<span>Entrar com Google</span></div>`;
  note.textContent = msg;
};

const cfg = await loadConfig();

// ---- Back do MUVVI (servidor na Oracle) ----
// O Google confirma o e-mail AQUI (o github.io é a origem autorizada no cliente OAuth) e o ID token segue num POST
// de formulário para o servidor, que confere o token com o Google, confere o e-mail na lista do MUVVI, abre a sessão
// no domínio dele e leva ao painel. ?volta=/muvvi/... (vindo do servidor) diz para qual página do painel voltar.
const volta = new URLSearchParams(location.search).get('volta') || '';
function entrarNoBackend(credential) {
  const f = document.createElement('form');
  f.method = 'POST';
  f.action = new URL('api/muvvi/admin/google', cfg.backend).href;
  for (const [k, v] of Object.entries({ credential, volta })) {
    const i = document.createElement('input');
    i.type = 'hidden'; i.name = k; i.value = v;
    f.append(i);
  }
  document.body.append(f);
  f.submit();
}

// ---- Pedir acesso (e-mail institucional) ----
// O Google já confirmou o e-mail, mas ele não está em users.json. Aqui a pessoa entra na fila; um administrador aprova.
// Pede um token de acesso (precisa de um clique, por isso é um botão) e o servidor confere o e-mail e o domínio.
function oferecerPedido() {
  if (!cfg.publicador || cfg.pedirAcesso === false) return;   // config.json › pedirAcesso:false = só quem já está em users.json entra
  const box = document.getElementById('pedido'), nome = document.getElementById('pedido-nome'), msg = document.getElementById('pedido-msg'), btn = document.getElementById('pedido-go');
  box.hidden = false;
  btn.onclick = async () => {
    if (nome.value.trim().length < 2) { msg.textContent = 'Escreva o seu nome.'; nome.focus(); return; }
    btn.disabled = true; msg.textContent = 'Abrindo o Google…';
    try {
      const r = await createPublicador({ url: cfg.publicador, clientId: cfg.googleClientId, slug: 'visitante' }).solicitar(nome.value.trim());
      msg.textContent = r.liberado ? 'Você já tem acesso: entre de novo com o Google.'
        : r.jaPedido ? 'O seu pedido já está na fila. Quem administra o site vai avaliar.'
        : 'Pedido enviado! Quem administra o site vai avaliar. Volte aqui e entre com o Google depois da aprovação.';
      if (r.liberado) btn.hidden = true;
    } catch (ex) { msg.textContent = ex.message; btn.disabled = false; }
  };
}
if (!cfg.googleClientId) {
  placeholder('Login com Google em breve — por enquanto use usuário e senha.');
} else if (!window.isSecureContext) {
  placeholder('O login com Google só funciona em https. Use usuário e senha por aqui.');
} else {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.onerror = () => placeholder('Não consegui carregar o Google. Verifique a conexão ou use usuário e senha.');
  s.onload = () => {
    google.accounts.id.initialize({
      client_id: cfg.googleClientId,
      callback: async ({ credential }) => {
        err.textContent = ''; note.textContent = 'Verificando…';
        if (cfg.backend) { note.textContent = 'Entrando no painel do MUVVI…'; return entrarNoBackend(credential); }
        try { await loginWithGoogle(credential, cfg.googleClientId); location.href = nextUrl; }
        catch (ex) { note.textContent = ''; err.textContent = ex.message; if (/não está liberado/.test(ex.message)) oferecerPedido(); }
      },
    });
    google.accounts.id.renderButton(gbtn, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR', width: Math.max(200, Math.min(320, innerWidth - 48 - 40 - 2)) });   // cabe no cartão em telas estreitas
  };
  document.head.append(s);
}

// ---- Só Google? (config.json: "loginSenha": false) ----
if (cfg.loginSenha === false) {
  document.querySelectorAll('#form label.f, #go, #ou').forEach((el) => { el.hidden = true; });
  if (!cfg.googleClientId) err.textContent = 'O login com Google ainda não foi configurado.';
}
