/**
 * Online class: join with a code (learner) or sign in (instructor); assignments, messages, sync.
 * Works only when online; everything else in the app keeps working offline.
 */
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../icons';
import { Card, BigButton } from '../components';
import { app, refreshLearners } from '../app-state';
import { online, joinClass, instructorSignIn, instructorSignUp, refreshRole, createClass, postAssignment, sendMessage, signOut, syncNow, instructorAccounts, setInstructor, type InstructorAccount } from '../../sync/account';
import type { Assignment, ClassInfo, Message } from '../../sync/sync';
import { PROGRAMMES, programmeById, unitsOfProgramme, unitById } from '../../curriculum/catalog';

function useAsync() {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => {
    setErr('');
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return { err, busy, run };
}

export function ClassPage() {
  const o = online.use();
  const a = o.account;
  return (
    <div class="class-page" data-testid="class-page">
      <h2>
        <Icon name="users" /> {t('class.title')}
      </h2>
      {!a ? (
        <SignedOut />
      ) : a.role === 'learner' ? (
        <LearnerClass />
      ) : a.role === 'instructor_pending' ? (
        <Pending />
      ) : a.role === 'refused' ? (
        <Pending refused />
      ) : (
        <>
          {a.role === 'owner' && <OwnerApprovals />}
          <InstructorClasses />
        </>
      )}
      {a && <SyncBar />}
    </div>
  );
}

function SyncBar() {
  const o = online.use();
  const a = o.account!;
  return (
    <Card>
      <p data-testid="sync-status">
        <Icon name={o.status === 'error' ? 'warn' : o.status === 'offline' ? 'x' : 'check'} /> {t('class.sync.' + o.status)} {o.detail && <small class="muted">{o.detail}</small>}
        {a.lastSync && (
          <small class="muted">
            {' '}
            · {t('class.lastSync')} {new Date(a.lastSync).toLocaleString()}
          </small>
        )}
      </p>
      <div class="actions">
        <BigButton icon="replay" tone="plain" label={t('class.syncNow')} onClick={() => void syncNow()} disabled={o.busy} testid="sync-now" />
        <BigButton
          icon="x"
          tone="plain"
          label={t('class.signOut')}
          onClick={async () => {
            if (confirm(t('class.signOutConfirm'))) await signOut();
          }}
        />
      </div>
      <p class="muted">
        <small>{t('class.privacy')}</small>
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- signed out --
function SignedOut() {
  const st = app.use();
  const current = st.learners.find((l) => l.id === st.learnerId);
  const [code, setCode] = useState('');
  const [name, setName] = useState(current?.name ?? '');
  const j = useAsync();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [iname, setIname] = useState('');
  const [msg, setMsg] = useState('');
  const i = useAsync();
  return (
    <>
      <Card>
        <h3>
          <Icon name="user" /> {t('class.joinTitle')}
        </h3>
        <p class="muted">{t('class.joinNote')}</p>
        <label class="row">
          <span>{t('class.code')}</span>
          <input value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())} maxLength={8} autocapitalize="characters" autocomplete="off" dir="ltr" data-testid="join-code" />
        </label>
        <label class="row">
          <span>{t('inst.nameOrId')}</span>
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} maxLength={40} data-testid="join-name" />
        </label>
        {current && <p class="muted">{t('class.keepsWork', { name: current.name })}</p>}
        {j.err && <p class="bad-text">{j.err}</p>}
        <BigButton
          icon="users"
          label={t('class.join')}
          disabled={j.busy || code.trim().length < 4 || !name.trim()}
          onClick={() =>
            void j.run(async () => {
              const r = await joinClass(code, name, st.learnerId ?? 'guest');
              await refreshLearners();
              app.set({ learnerId: r.uid });
            })
          }
          testid="join"
        />
      </Card>
      <Card>
        <h3>
          <Icon name="lock" /> {t('class.instructorTitle')}
        </h3>
        <div class="seg">
          <button class={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>
            {t('class.signIn')}
          </button>
          <button class={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>
            {t('class.signUp')}
          </button>
        </div>
        {mode === 'up' && (
          <label class="row">
            <span>{t('class.yourName')}</span>
            <input value={iname} onInput={(e) => setIname((e.target as HTMLInputElement).value)} maxLength={60} />
          </label>
        )}
        <label class="row">
          <span>{t('class.email')}</span>
          <input type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} autocomplete="email" dir="ltr" />
        </label>
        <label class="row">
          <span>{t('class.password')}</span>
          <input type="password" value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} autocomplete={mode === 'up' ? 'new-password' : 'current-password'} dir="ltr" />
        </label>
        {i.err && <p class="bad-text">{i.err}</p>}
        {msg && <p class="ok-text">{msg}</p>}
        <BigButton
          icon="check"
          label={t(mode === 'in' ? 'class.signIn' : 'class.signUp')}
          disabled={i.busy || !email.includes('@') || pw.length < 8 || (mode === 'up' && !iname.trim())}
          onClick={() =>
            void i.run(async () => {
              if (mode === 'in') await instructorSignIn(email, pw);
              else {
                const r = await instructorSignUp(email, pw, iname);
                if (r.needsConfirmation) setMsg(t('class.checkEmail'));
              }
            })
          }
        />
        <p class="muted">
          <small>{t('class.instructorNote')}</small>
        </p>
      </Card>
    </>
  );
}

function Pending({ refused }: { refused?: boolean }) {
  const r = useAsync();
  return (
    <Card>
      <h3>{t(refused ? 'class.refusedTitle' : 'class.pendingTitle')}</h3>
      <p>{t(refused ? 'class.refusedText' : 'class.pendingText')}</p>
      {r.err && <p class="bad-text">{r.err}</p>}
      <BigButton icon="replay" label={t('class.checkAgain')} onClick={() => void r.run(refreshRole)} disabled={r.busy} />
    </Card>
  );
}

// --------------------------------------------------------------------- owner --
/** the project owner approves, refuses or withdraws instructor accounts (the database checks it) */
function OwnerApprovals() {
  const [list, setList] = useState<InstructorAccount[] | null>(null);
  const r = useAsync();
  const load = () => r.run(async () => setList(await instructorAccounts()));
  useEffect(() => {
    void load();
  }, []);
  const pending = list?.filter((x) => x.role === 'instructor_pending') ?? [];
  const decide = (x: InstructorAccount, approve: boolean) =>
    r.run(async () => {
      await setInstructor(x.id, approve);
      setList(await instructorAccounts());
    });
  return (
    <Card>
      <h3>
        <Icon name="lock" /> {t('class.ownerTitle')}
      </h3>
      <p class="muted">{t('class.ownerNote')}</p>
      {r.err && <p class="bad-text">{r.err}</p>}
      {list && pending.length === 0 && <p data-testid="no-pending">{t('class.noPending')}</p>}
      <ul class="assign-list" data-testid="instructor-accounts">
        {(list ?? []).map((x) => (
          <li>
            <b>{x.display_name || '—'}</b> <small class="muted" dir="ltr">{x.email}</small>
            <div class="muted">
              {t('class.acct.' + x.role)} · {new Date(x.created_at).toLocaleDateString()}
            </div>
            <div class="actions">
              {x.role !== 'instructor' && <BigButton icon="check" label={t('class.approve')} onClick={() => void decide(x, true)} disabled={r.busy} testid={'approve-' + x.id} />}
              {x.role !== 'refused' && <BigButton icon="x" tone="plain" label={t(x.role === 'instructor' ? 'class.withdraw' : 'class.refuse')} onClick={() => void decide(x, false)} disabled={r.busy} testid={'refuse-' + x.id} />}
            </div>
          </li>
        ))}
      </ul>
      <BigButton icon="replay" tone="plain" label={t('class.checkAgain')} onClick={() => void load()} disabled={r.busy} />
    </Card>
  );
}

// ------------------------------------------------------------------- learner --
function assignmentLink(a: Assignment): string {
  if (a.kind === 'unit') return '#/learn/u/' + a.ref;
  if (a.kind === 'test') return '#/learn/q/' + a.ref;
  if (a.kind === 'lesson') return '#/learn/l/' + a.ref;
  if (a.kind === 'exercise') return '#/train/' + a.ref;
  return '#/learn/exam/' + a.ref;
}

function assignmentTitle(a: Assignment): string {
  if (a.kind === 'unit' || a.kind === 'test') return `${t('class.kind.' + a.kind)}: ${unitById(a.ref)?.title ?? a.ref}`;
  if (a.kind === 'lesson') return `${t('class.kind.lesson')}: ${a.ref.split('/').pop()}`;
  return `${t('class.kind.' + a.kind)}: ${a.ref}`;
}

export function AssignmentList({ items }: { items: Assignment[] }) {
  if (!items.length) return <p class="muted">{t('class.noAssignments')}</p>;
  return (
    <ul class="assign-list" data-testid="assignments">
      {items.map((a) => (
        <li>
          <a href={assignmentLink(a)}>
            <Icon name="clipboard" size={18} /> {assignmentTitle(a)}
          </a>
          {a.due && <small class="muted"> · {t('class.due', { date: a.due })}</small>}
          {a.note && <div class="muted">{a.note}</div>}
        </li>
      ))}
    </ul>
  );
}

function LearnerClass() {
  const o = online.use();
  const a = o.account!;
  const c = a.classes[0];
  return (
    <>
      <Card>
        <h3>
          <Icon name="users" /> {c?.name}
        </h3>
        <p class="muted">
          {t('class.instructor')}: {c?.instructorName} · {programmeById(c?.programmeId ?? '')?.title ?? ''}
        </p>
        <h4>{t('class.assignments')}</h4>
        <AssignmentList items={o.assignments} />
      </Card>
      {c && <Messages cls={c} toInstructor />}
    </>
  );
}

function Messages({ cls, toInstructor, learners }: { cls: ClassInfo; toInstructor?: boolean; learners?: { id: string; name: string }[] }) {
  const o = online.use();
  const me = o.account!.session.user.id;
  const [body, setBody] = useState('');
  const [to, setTo] = useState<string>('');
  const r = useAsync();
  const list = o.messages.filter((m) => m.class_id === cls.id);
  const nameOf = (id: string) => (id === me ? t('class.you') : (learners?.find((l) => l.id === id)?.name ?? (id === cls.instructorId ? cls.instructorName : t('class.instructor'))));
  return (
    <Card>
      <h3>
        <Icon name="info" /> {t('class.messages')}
      </h3>
      <ul class="msg-list" data-testid="messages">
        {list.length === 0 && <li class="muted">{t('class.noMessages')}</li>}
        {list.map((m: Message) => (
          <li class={m.author_id === me ? 'mine' : ''}>
            <small class="muted">
              {nameOf(m.author_id)} {m.to_user ? '→ ' + nameOf(m.to_user) : '→ ' + t('class.everyone')} · {new Date(m.created_at).toLocaleString()}
            </small>
            <p>{m.body}</p>
          </li>
        ))}
      </ul>
      {!toInstructor && learners && (
        <label class="row">
          <span>{t('class.to')}</span>
          <select value={to} onChange={(e) => setTo((e.target as HTMLSelectElement).value)}>
            <option value="">{t('class.everyone')}</option>
            {learners.map((l) => (
              <option value={l.id}>{l.name}</option>
            ))}
          </select>
        </label>
      )}
      <textarea rows={3} value={body} onInput={(e) => setBody((e.target as HTMLTextAreaElement).value)} maxLength={2000} placeholder={t(toInstructor ? 'class.askInstructor' : 'class.writeMessage')} aria-label={t('class.writeMessage')} data-testid="message-body" />
      {r.err && <p class="bad-text">{r.err}</p>}
      <BigButton
        icon="upload"
        label={t('class.send')}
        disabled={r.busy || !body.trim()}
        onClick={() =>
          void r.run(async () => {
            const toUser = toInstructor ? (o.account!.classes[0]?.instructorId ?? null) : to || null;
            await sendMessage(cls.id, body, toUser);
            setBody('');
          })
        }
        testid="send-message"
      />
    </Card>
  );
}

// ---------------------------------------------------------------- instructor --
function InstructorClasses() {
  const o = online.use();
  const st = app.use();
  const a = o.account!;
  const [name, setName] = useState('');
  const [prog, setProg] = useState(PROGRAMMES[0].id);
  const r = useAsync();
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    if (!sel && a.classes[0]) setSel(a.classes[0].id);
  }, [a.classes.length]);
  const cls = a.classes.find((c) => c.id === sel);
  return (
    <>
      <Card>
        <h3>
          <Icon name="users" /> {t('class.yourClasses')}
        </h3>
        {a.classes.length === 0 && <p class="muted">{t('class.noClasses')}</p>}
        <div class="seg wrap">
          {a.classes.map((c) => (
            <button class={c.id === sel ? 'on' : ''} onClick={() => setSel(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
        {cls && (
          <p class="big-text" data-testid="join-code-show">
            {t('class.codeIs')}{' '}
            <b dir="ltr" class="code">
              {cls.joinCode}
            </b>
          </p>
        )}
        <details>
          <summary>{t('class.newClass')}</summary>
          <label class="row">
            <span>{t('class.className')}</span>
            <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} maxLength={80} />
          </label>
          <label class="row">
            <span>{t('learn.qualification')}</span>
            <select value={prog} onChange={(e) => setProg((e.target as HTMLSelectElement).value)}>
              {PROGRAMMES.map((p) => (
                <option value={p.id}>{p.title}</option>
              ))}
            </select>
          </label>
          {r.err && <p class="bad-text">{r.err}</p>}
          <BigButton
            icon="plus"
            label={t('class.create')}
            disabled={r.busy || !name.trim()}
            onClick={() =>
              void r.run(async () => {
                const c = await createClass(name, prog);
                setSel(c.id);
                setName('');
              })
            }
          />
        </details>
      </Card>
      {cls && <AssignForm cls={cls} />}
      {cls && (
        <Card>
          <h4>{t('class.assignments')}</h4>
          <AssignmentList items={o.assignments.filter((x) => x.class_id === cls.id)} />
          <p>
            <a class="link" href="#/instructor/logbook">
              <Icon name="clipboard" size={18} /> {t('class.reviewEvidence')}
            </a>{' '}
            ·{' '}
            <a class="link" href="#/instructor/class">
              <Icon name="chart" size={18} /> {t('inst.class')}
            </a>
          </p>
        </Card>
      )}
      {cls && <Messages cls={{ ...cls, instructorId: a.session.user.id, instructorName: a.displayName }} learners={st.learners.filter((l) => l.remote).map((l) => ({ id: l.id, name: l.name }))} />}
    </>
  );
}

function AssignForm({ cls }: { cls: ClassInfo }) {
  const p = programmeById(cls.programmeId) ?? PROGRAMMES[0];
  const units = unitsOfProgramme(p).filter((x) => x.unit);
  const [kind, setKind] = useState<Assignment['kind']>('unit');
  const [ref, setRef] = useState(units[0]?.unit?.id ?? '');
  const [note, setNote] = useState('');
  const [due, setDue] = useState('');
  const r = useAsync();
  return (
    <Card>
      <h3>
        <Icon name="clipboard" /> {t('class.assign')}
      </h3>
      <div class="seg wrap">
        {(['unit', 'test', 'exam'] as const).map((k) => (
          <button class={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {t('class.kind.' + k)}
          </button>
        ))}
      </div>
      {kind === 'exam' ? (
        <p class="muted">{p.redSeal}</p>
      ) : (
        <select value={ref} onChange={(e) => setRef((e.target as HTMLSelectElement).value)} aria-label={t('class.kind.unit')}>
          {units.map((u) => (
            <option value={u.unit!.id}>{u.ref.title}</option>
          ))}
        </select>
      )}
      <label class="row">
        <span>{t('class.dueDate')}</span>
        <input type="date" value={due} onInput={(e) => setDue((e.target as HTMLInputElement).value)} />
      </label>
      <textarea rows={2} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} maxLength={1000} placeholder={t('inst.note')} aria-label={t('inst.note')} />
      {r.err && <p class="bad-text">{r.err}</p>}
      <BigButton icon="upload" label={t('class.assignSend')} disabled={r.busy} onClick={() => void r.run(() => postAssignment(cls.id, kind, kind === 'exam' ? p.redSeal : ref, note.trim(), due || null))} />
    </Card>
  );
}
