import { useEffect, useRef, useState } from 'react';
import { doc, setDoc, getDoc, updateDoc, onSnapshot, collection, writeBatch } from 'firebase/firestore';
import { db, ensureUser } from './firebase';
import { QUESTIONS } from './questions';

const DUR = 20; // segundos por pergunta
const NUM_Q = 10; // perguntas por partida
const COLORS = ['red', 'blue', 'yellow', 'green'];
const SHAPES = ['▲', '◆', '●', '■'];
const shuffle = (a) => [...a].sort(() => Math.random() - 0.5);
const ranked = (l) => [...l].sort((a, b) => (b.score || 0) - (a.score || 0));

export default function App() {
  const [user, setUser] = useState(null);
  const [err, setErr] = useState('');
  const [session, setSession] = useState(null);
  useEffect(() => {
    ensureUser().then(setUser).catch((e) => setErr('Falha no login: ' + e.message));
  }, []);
  if (err) return <div className="screen"><h2>{err}</h2><p>Ative o login Anônimo no Firebase e confira o firebaseConfig.js.</p></div>;
  if (!user) return <div className="screen"><h2>Carregando…</h2></div>;
  if (!session) return <Home user={user} onStart={setSession} />;
  const leave = () => setSession(null);
  return session.role === 'host'
    ? <Host pin={session.pin} leave={leave} />
    : <Player pin={session.pin} uid={user.uid} leave={leave} />;
}

function Home({ user, onStart }) {
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function create() {
    setBusy(true); setMsg('');
    try {
      let code;
      do { code = String(Math.floor(100000 + Math.random() * 900000)); }
      while ((await getDoc(doc(db, 'rooms', code))).exists());
      await setDoc(doc(db, 'rooms', code), {
        hostId: user.uid, status: 'lobby', qIndex: 0, startedAt: 0,
        questions: shuffle(QUESTIONS).slice(0, NUM_Q), createdAt: Date.now(),
      });
      onStart({ role: 'host', pin: code });
    } catch (e) { setMsg('Erro: ' + e.message); setBusy(false); }
  }

  async function join() {
    if (!name.trim() || pin.length !== 6) return setMsg('Digite o PIN de 6 dígitos e seu apelido.');
    setBusy(true); setMsg('');
    try {
      const r = await getDoc(doc(db, 'rooms', pin));
      if (!r.exists()) throw new Error('Sala não encontrada.');
      if (r.data().status !== 'lobby') throw new Error('O jogo já começou.');
      await setDoc(doc(db, 'rooms', pin, 'players', user.uid), {
        name: name.trim().slice(0, 14), score: 0, lastPoints: 0, lastCorrect: false, answer: null,
      });
      onStart({ role: 'player', pin });
    } catch (e) { setMsg(e.message); setBusy(false); }
  }

  return (
    <div className="screen">
      <h1>📖 Quiz Bíblico Teen</h1>
      <div className="card">
        <input inputMode="numeric" maxLength={6} placeholder="PIN da sala" value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        <input maxLength={14} placeholder="Seu apelido" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn blue" disabled={busy} onClick={join}>Entrar na sala</button>
      </div>
      <p className="or">ou</p>
      <button className="btn green" disabled={busy} onClick={create}>Sou professor — criar sala</button>
      {msg && <p className="msg">{msg}</p>}
    </div>
  );
}

function Options({ q, onPick, picked, correct }) {
  return (
    <div className="options">
      {q.o.map((txt, i) => (
        <button key={i} disabled={!onPick} onClick={() => onPick && onPick(i)}
          className={`opt ${COLORS[i]} ${picked === i ? 'picked' : ''} ${correct != null && correct !== i ? 'dim' : ''}`}>
          <span>{SHAPES[i]}</span> {txt}
        </button>
      ))}
    </div>
  );
}

function Board({ list, max = 5 }) {
  return (
    <ol className="board">
      {ranked(list).slice(0, max).map((p) => (
        <li key={p.id}><b>{p.name}</b><span>{p.score || 0}</span></li>
      ))}
    </ol>
  );
}

function Host({ pin, leave }) {
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [now, setNow] = useState(Date.now());
  const revealing = useRef(false);

  useEffect(() => onSnapshot(doc(db, 'rooms', pin), (s) => setRoom(s.data())), [pin]);
  useEffect(() => onSnapshot(collection(db, 'rooms', pin, 'players'),
    (s) => setPlayers(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [pin]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  const q = room?.questions?.[room.qIndex];
  const left = room?.status === 'question' ? Math.max(0, Math.ceil(DUR - (now - room.startedAt) / 1000)) : 0;
  const answered = players.filter((p) => p.answer?.q === room?.qIndex).length;

  useEffect(() => {
    if (room?.status === 'question' && (left === 0 || (players.length > 0 && answered === players.length))) reveal();
  }); // eslint-disable-line

  async function reveal() {
    if (revealing.current) return;
    revealing.current = true;
    const b = writeBatch(db);
    players.forEach((p) => {
      const a = p.answer;
      const ok = a?.q === room.qIndex && a.choice === q.c;
      const pts = ok ? Math.round(1000 * (1 - Math.min(a.ms, DUR * 1000) / (DUR * 1000) / 2)) : 0;
      b.update(doc(db, 'rooms', pin, 'players', p.id), { score: (p.score || 0) + pts, lastPoints: pts, lastCorrect: ok });
    });
    b.update(doc(db, 'rooms', pin), { status: 'reveal' });
    await b.commit();
  }

  async function start() {
    revealing.current = false;
    await updateDoc(doc(db, 'rooms', pin), { status: 'question', qIndex: 0, startedAt: Date.now() });
  }
  async function next() {
    revealing.current = false;
    const last = room.qIndex + 1 >= room.questions.length;
    await updateDoc(doc(db, 'rooms', pin), last
      ? { status: 'finished' }
      : { status: 'question', qIndex: room.qIndex + 1, startedAt: Date.now() });
  }

  if (!room) return <div className="screen"><h2>Carregando sala…</h2></div>;

  if (room.status === 'lobby') return (
    <div className="screen">
      <p>Entre com o PIN:</p>
      <div className="pin">{pin}</div>
      <p>{players.length} jogador(es) na sala</p>
      <div className="chips">{players.map((p) => <span key={p.id}>{p.name}</span>)}</div>
      <button className="btn green" disabled={!players.length} onClick={start}>Iniciar jogo</button>
      <button className="link" onClick={leave}>Sair</button>
    </div>
  );

  if (room.status === 'question') return (
    <div className="screen">
      <div className="top"><span>{room.qIndex + 1}/{room.questions.length}</span><span className="timer">{left}s</span><span>{answered}/{players.length} ✔</span></div>
      <h2 className="q">{q.t}</h2>
      <Options q={q} />
      <button className="link" onClick={reveal}>Revelar agora</button>
    </div>
  );

  if (room.status === 'reveal') {
    const counts = q.o.map((_, i) => players.filter((p) => p.answer?.q === room.qIndex && p.answer.choice === i).length);
    return (
      <div className="screen">
        <h2 className="q">{q.t}</h2>
        <Options q={q} correct={q.c} />
        <p className="counts">{counts.map((c, i) => `${SHAPES[i]} ${c}`).join('   ')}</p>
        <h3>Top 5</h3>
        <Board list={players} />
        <button className="btn blue" onClick={next}>{room.qIndex + 1 >= room.questions.length ? 'Ver resultado final' : 'Próxima'}</button>
      </div>
    );
  }

  return (
    <div className="screen">
      <h1>🏆 Resultado final</h1>
      <Board list={players} max={10} />
      <button className="btn green" onClick={leave}>Encerrar</button>
    </div>
  );
}

function Player({ pin, uid, leave }) {
  const [room, setRoom] = useState(null);
  const [all, setAll] = useState([]);
  const [sent, setSent] = useState(null);
  const t0 = useRef(0);

  useEffect(() => onSnapshot(doc(db, 'rooms', pin), (s) => setRoom(s.exists() ? s.data() : false)), [pin]);
  useEffect(() => onSnapshot(collection(db, 'rooms', pin, 'players'),
    (s) => setAll(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [pin]);
  useEffect(() => {
    if (room?.status === 'question') { t0.current = Date.now(); setSent(null); }
  }, [room?.status, room?.qIndex]);

  const me = all.find((p) => p.id === uid);
  const pos = ranked(all).findIndex((p) => p.id === uid) + 1;

  async function pick(i) {
    if (sent !== null || room.status !== 'question') return;
    setSent(i);
    await updateDoc(doc(db, 'rooms', pin, 'players', uid), { answer: { q: room.qIndex, choice: i, ms: Date.now() - t0.current } });
  }

  if (room === false) return <div className="screen"><h2>A sala foi encerrada.</h2><button className="btn blue" onClick={leave}>Voltar</button></div>;
  if (!room || !me) return <div className="screen"><h2>Conectando…</h2></div>;
  const q = room.questions[room.qIndex];

  if (room.status === 'lobby') return (
    <div className="screen"><h2>Você está dentro, {me.name}! 🙌</h2><p>Aguarde o professor iniciar…</p></div>
  );
  if (room.status === 'question') return sent === null ? (
    <div className="screen">
      <h2 className="q">{q.t}</h2>
      <Options q={q} onPick={pick} />
    </div>
  ) : (
    <div className="screen"><h2>Resposta enviada ✅</h2><p>Aguardando os outros…</p></div>
  );
  if (room.status === 'reveal') return (
    <div className={`screen ${me.lastCorrect ? 'ok' : 'bad'}`}>
      <h1>{me.lastCorrect ? '✅ Acertou!' : '❌ Errou'}</h1>
      <h2>+{me.lastPoints} pontos</h2>
      <p>Total: {me.score} • Posição: {pos}º</p>
      {!me.lastCorrect && <p>Resposta certa: <b>{q.o[q.c]}</b></p>}
    </div>
  );
  return (
    <div className="screen">
      <h1>{pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : '🎉'} {pos}º lugar</h1>
      <h2>{me.score} pontos</h2>
      <Board list={all} />
      <button className="btn blue" onClick={leave}>Sair</button>
    </div>
  );
}
