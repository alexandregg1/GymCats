import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  useStore, AVATARS, AVATAR_NAMES, avatarUrl, isCustomAvatar,
  computeStreak, latestWeightKg,
} from '../lib/store.jsx';
import { getMilestoneInfo } from '../lib/milestones.js';
import { requestGalleryAccess, compressAvatarFile, GALLERY_LEVEL_LABELS } from '../lib/galleryAvatar.js';
import GalleryPermissionSheet from '../components/GalleryPermissionSheet.jsx';
import StreakShareModal from '../components/StreakShareModal.jsx';
import { navigate } from '../lib/router.js';
import { requestPermission, notify, notificationsSupported, isNative } from '../lib/notifications.js';
import { getToken, syncSteps, disconnect, isNativeHealth, openHealthSettings } from '../lib/googleHealth.js';
import { isNativeStepSensor, requestStepSensorPermission, startStepSensor, stopStepSensor } from '../lib/stepSensor.js';
import { todayKey } from '../lib/date.js';
import { Sheet, Toggle, toast, fmtNum } from '../components/UI.jsx';
import {
  IChevL, IChevR, IBell, IRefresh, IEdit, ICamera, IChart, IRuler,
  IList, IMoon, IFoot, IUpload, ITrash, ICardio,
} from '../components/Icons.jsx';
import { GoalsSheet } from './Nutrition.jsx';

const THEME_LABELS = { system: 'Sistema', light: 'Claro', dark: 'Escuro' };

export default function Settings() {
  const { user, data, update, theme, setTheme, updateProfile, logout, deleteProfile, exportBackup, importBackup } = useStore();
  const [name, setName] = useState(user.name);
  const [pin, setPin] = useState('');
  const [sheet, setSheet] = useState(null); // 'profile' | 'theme' | 'notifs' | 'health' | 'groq' | 'backup' | null
  const [goals, setGoals] = useState(false);
  const [showStreak, setShowStreak] = useState(false);
  const [gallerySheet, setGallerySheet] = useState(false);
  const [clientId, setClientId] = useState(data.settings.google.clientId);
  const [groqKey, setGroqKey] = useState(data.settings.groqApiKey || '');
  const fileRef = useRef();
  const avatarFileRef = useRef();

  const n = data.settings.notifications;
  const g = data.settings.google;
  const galleryPerm = data.settings.galleryPermission;
  const stepSensorOn = !!data.settings.stepSensor?.enabled;
  const streak = computeStreak(data);
  const weightKg = latestWeightKg(data);
  const { current: curMilestone, next: nextMilestone } = getMilestoneInfo(streak);

  const setN = (patch) => update((d) => { Object.assign(d.settings.notifications, patch); });

  const handleGalleryPermission = async (level) => {
    setGallerySheet(false);
    const res = await requestGalleryAccess(level);
    const finalLevel = res?.level || level;
    update((d) => { d.settings.galleryPermission = finalLevel; });
    if (finalLevel === 'none' || !res?.granted) {
      toast('Acesso à galeria desativado — usando avatares do GymCats');
      return;
    }
    avatarFileRef.current?.click();
  };

  const handleAvatarFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const dataUrl = await compressAvatarFile(f);
      await updateProfile({ avatar: dataUrl });
      toast('Foto de perfil atualizada!');
    } catch (err) {
      toast(err?.message || 'Não foi possível carregar a foto');
    }
  };

  const toggleStepSensor = async (on) => {
    if (!on) {
      await stopStepSensor();
      update((d) => { d.settings.stepSensor.enabled = false; });
      toast('Sensor de passos desativado');
      return;
    }
    try {
      const granted = await requestStepSensorPermission();
      if (!granted) return toast('Permissão de atividade física negada');
      update((d) => { d.settings.stepSensor.enabled = true; });
      const res = await startStepSensor().catch(() => null);
      if (res?.steps) {
        const k = todayKey();
        update((d) => { d.steps[k] = Math.max(d.steps[k] || 0, res.steps); });
      }
      window.dispatchEvent(new Event('gymcats:step-sensor-start'));
      toast('Sensor de passos ativado!');
    } catch (e) {
      toast(e?.message || 'Sensor de passos indisponível neste dispositivo');
    }
  };

  const enableNotifs = async (on) => {
    if (!on) return setN({ enabled: false });
    try {
      await requestPermission();
      setN({ enabled: true });
      notify('Notificações ativadas 🐾', 'Vamos te lembrar do treino, da água e dos passos.');
    } catch (e) {
      toast(e.message);
    }
  };

  const connectGoogle = async () => {
    const id = clientId.trim();
    update((d) => { d.settings.google.clientId = id; });
    try {
      await getToken(id);
      const steps = await syncSteps(id).catch((e) => { toast(e.message); return null; });
      update((d) => {
        d.settings.google.connected = true;
        d.settings.google.lastSync = Date.now();
        if (steps != null) d.steps[todayKey()] = steps;
      });
      toast(steps != null ? `Conectado! ${fmtNum(steps)} passos hoje` : 'Conectado ao Google');
    } catch (e) {
      toast(e.message);
    }
  };

  const doExport = async () => {
    const filename = `gymcats-${user.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayKey()}.json`;
    const content = JSON.stringify(exportBackup(), null, 2);
    if (Capacitor.isNativePlatform()) {
      try {
        const saved = await Filesystem.writeFile({
          path: filename,
          data: content,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({
          title: 'Backup GymCats',
          files: [saved.uri],
          dialogTitle: 'Salvar ou enviar backup (.json)',
        });
      } catch (e) {
        if (e?.name !== 'AbortError') toast('Não foi possível exportar o backup');
      }
      return;
    }
    const blob = new Blob([content], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Backup baixado!');
  };

  const doImport = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      if (!confirm('Substituir os dados deste perfil pelos do backup?')) return;
      importBackup(json);
      toast('Backup restaurado');
    } catch (err) {
      toast(err.message);
    }
  };

  return (
    <>
      {/* Topo estilo perfil */}
      <div className="page-title" style={{ paddingBottom: 6 }}>
        <button className="icon-btn" onClick={() => navigate('home')} aria-label="Voltar"><IChevL /></button>
      </div>

      {/* Hero do Perfil */}
      <section className="profile-hero">
        <button type="button" className="profile-avatar-wrap" onClick={() => setSheet('profile')} aria-label="Alterar avatar">
          <img className={isCustomAvatar(user.avatar) ? '' : 'pixel'} src={avatarUrl(user.avatar)} alt={user.name} />
          <span className="profile-cam-badge"><ICamera width="14" height="14" /></span>
        </button>
        <h1 className="profile-name">{user.name}</h1>
        <div className="row" style={{ gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
          <span className="tag">GymCats</span>
          <span className="muted tiny">{user.pinHash ? '🔒 Protegido por PIN' : 'Perfil local'}</span>
        </div>
        <button type="button" className="profile-edit-btn" onClick={() => setSheet('profile')}>
          <IEdit width="15" height="15" /> Editar perfil e avatar
        </button>
      </section>

      {/* 3 estatísticas principais */}
      <div className="profile-kpis">
        <div>
          <b>{fmtNum(data.logs.length)}</b>
          <span>treinos feitos</span>
        </div>
        <div>
          <b>{fmtNum(streak)}</b>
          <span>dias seguidos</span>
        </div>
        <div>
          <b>{fmtNum(weightKg, 1)}</b>
          <span>kg hoje</span>
        </div>
      </div>

      {/* Banner roxo de Sequência & Marcos (identidade GymCats) */}
      <button type="button" className="profile-banner" onClick={() => setShowStreak(true)}>
        <div className="profile-banner-title">
          {streak > 0
            ? `${streak} ${streak === 1 ? 'dia' : 'dias'} de sequência no GymCats`
            : 'Comece sua sequência hoje'}
        </div>
        <div className="profile-banner-sub">
          {nextMilestone
            ? `Próximo marco: ${nextMilestone.title} (${nextMilestone.days} dias).`
            : curMilestone
              ? `Marco atual: ${curMilestone.title} 🔥`
              : 'Treino, nutrição, água, passos ou medidas contam todos os dias.'}
        </div>
        <span className="profile-banner-cta">Ver marcos →</span>
      </button>

      {/* Seção: Evolução */}
      <div className="settings-section-title">Evolução</div>
      <div className="settings-group">
        <SettingsRow
          icon={<IChart width="18" height="18" />}
          title="Metas diárias e peso"
          sub={`${fmtNum(data.settings.calorieGoal)} kcal · ${fmtNum(data.settings.waterGoal)} ml${data.settings.weightGoal != null ? ` · meta ${fmtNum(data.settings.weightGoal, 1)} kg` : ''}`}
          onClick={() => setGoals(true)}
        />
        <SettingsRow
          icon={<IRuler width="18" height="18" />}
          title="Medidas corporais"
          sub={`${fmtNum(weightKg, 1)} kg`}
          onClick={() => navigate('evolucao')}
        />
        <SettingsRow
          icon={<IList width="18" height="18" />}
          title="Minhas fichas"
          sub={`${data.workouts.length} ${data.workouts.length === 1 ? 'treino salvo' : 'treinos salvos'}`}
          onClick={() => navigate('treinos')}
        />
      </div>

      {/* Seção: Conta e preferências */}
      <div className="settings-section-title">Conta e preferências</div>
      <div className="settings-group">
        <SettingsRow
          icon={<IMoon width="18" height="18" />}
          title="Aparência e tema"
          sub={`Tema: ${THEME_LABELS[theme] || theme}`}
          onClick={() => setSheet('theme')}
        />
        <SettingsRow
          icon={<IBell width="18" height="18" />}
          title="Notificações"
          sub={n.enabled ? 'Lembretes ativados' : 'Desativadas'}
          onClick={() => setSheet('notifs')}
        />
        {isNativeStepSensor() && (
          <div className="settings-row">
            <span className="settings-row-ico"><IFoot width="18" height="18" /></span>
            <div className="grow">
              <div className="small" style={{ fontWeight: 700 }}>Sensor de passos (celular)</div>
              <div className="muted tiny">Contagem automática em segundo plano</div>
            </div>
            <Toggle checked={stepSensorOn} onChange={toggleStepSensor} />
          </div>
        )}
        <SettingsRow
          icon={<ICardio width="18" height="18" />}
          title={isNativeHealth() ? 'Health Connect' : 'Google Health'}
          sub={g.connected ? 'Conectado e sincronizando' : 'Sincronizar passos e treinos'}
          onClick={() => setSheet('health')}
        />
        <SettingsRow
          icon={<ICamera width="18" height="18" />}
          title="Nutrição por foto (Groq IA)"
          sub={data.settings.groqApiKey ? 'Chave API configurada' : 'Configure sua chave gratuita'}
          onClick={() => setSheet('groq')}
        />
        <SettingsRow
          icon={<IUpload width="18" height="18" />}
          title="Backup dos dados"
          sub="Exportar ou restaurar arquivo .json"
          onClick={() => setSheet('backup')}
        />
      </div>

      {/* Ações da conta */}
      <div className="settings-footer-actions">
        <button type="button" className="settings-text-btn" onClick={logout}>
          Trocar de perfil
        </button>
        <button
          type="button"
          className="settings-text-btn danger"
          onClick={() => {
            if (confirm(`Excluir o perfil "${user.name}" e TODOS os seus dados deste aparelho?`)) deleteProfile(user.id);
          }}
        >
          <ITrash width="16" height="16" /> Excluir perfil
        </button>
      </div>

      <p className="center muted tiny" style={{ marginTop: 18 }}>
        GymCats, versão {typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0'} · feito com 💜 e 🐾
      </p>

      {/* Inputs ocultos */}
      <input ref={avatarFileRef} type="file" accept="image/*" hidden onChange={handleAvatarFile} />
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={doImport} />

      {/* Sheets modais */}
      {sheet === 'profile' && (
        <Sheet title="Editar perfil e avatar" onClose={() => setSheet(null)}>
          <div className="avatar-pick">
            {AVATARS.map((a) => (
              <button type="button" key={a} className={`avatar-opt ${user.avatar === a ? 'on' : ''}`} onClick={() => updateProfile({ avatar: a })}>
                <img src={avatarUrl(a)} alt={AVATAR_NAMES[a] || ''} />
                {AVATAR_NAMES[a] && <span>{AVATAR_NAMES[a]}</span>}
              </button>
            ))}
            {isCustomAvatar(user.avatar) && (
              <button type="button" className="avatar-opt on" onClick={() => setGallerySheet(true)}>
                <img src={avatarUrl(user.avatar)} alt="Galeria" style={{ objectFit: 'cover', imageRendering: 'auto' }} />
                <span>Galeria</span>
              </button>
            )}
          </div>
          <div className="row between" style={{ marginBottom: 14, gap: 8 }}>
            <button type="button" className="btn ghost sm" onClick={() => setGallerySheet(true)}>
              Escolher da galeria
            </button>
            {galleryPerm && (
              <span className="muted tiny">Galeria: {GALLERY_LEVEL_LABELS[galleryPerm] || galleryPerm}</span>
            )}
          </div>
          <label className="field">
            <span>Nome</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && updateProfile({ name: name.trim() })} />
          </label>
          <label className="field" style={{ marginBottom: 6 }}>
            <span>{user.pinHash ? 'Alterar PIN (vazio = remover)' : 'Definir PIN (4–6 números)'}</span>
            <div className="row">
              <input className="input" type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
              <button className="btn sm" onClick={async () => {
                if (pin && pin.length < 4) return toast('PIN muito curto');
                await updateProfile({ pin });
                setPin('');
                toast(pin ? 'PIN salvo' : 'PIN removido');
              }}>Salvar</button>
            </div>
          </label>
        </Sheet>
      )}

      {sheet === 'theme' && (
        <Sheet title="Aparência e tema" onClose={() => setSheet(null)}>
          <div className="segmented" style={{ marginBottom: 0 }}>
            {[['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, l]) => (
              <button key={v} className={theme === v ? 'active' : ''} onClick={() => setTheme(v)}>{l}</button>
            ))}
          </div>
        </Sheet>
      )}

      {sheet === 'notifs' && (
        <Sheet title="Notificações" onClose={() => setSheet(null)}>
          <div className="row between" style={{ marginBottom: 12 }}>
            <b className="small">Ativar lembretes</b>
            <Toggle checked={n.enabled} onChange={enableNotifs} />
          </div>
          {!notificationsSupported() && <p className="small muted">Este navegador não suporta notificações.</p>}
          {n.enabled && (
            <>
              <div className="list-item">
                <div className="grow"><b className="small">Treino do dia</b><div className="muted tiny">Lembrete no horário escolhido</div></div>
                <input className="input sm" type="time" style={{ width: 110 }} value={n.workoutTime} onChange={(e) => setN({ workoutTime: e.target.value })} />
              </div>
              <div className="list-item">
                <div className="grow"><b className="small">Beber água</b><div className="muted tiny">Até bater a meta</div></div>
                <Toggle checked={n.waterEnabled} onChange={(v) => setN({ waterEnabled: v })} />
              </div>
              {n.waterEnabled && (
                <div className="grid3" style={{ marginBottom: 6 }}>
                  <label className="field"><span>A cada</span>
                    <select className="input sm" value={n.waterInterval} onChange={(e) => setN({ waterInterval: +e.target.value })}>
                      {[30, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60}h`}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>Das</span><input className="input sm" type="time" value={n.waterStart} onChange={(e) => setN({ waterStart: e.target.value })} /></label>
                  <label className="field"><span>Até</span><input className="input sm" type="time" value={n.waterEnd} onChange={(e) => setN({ waterEnd: e.target.value })} /></label>
                </div>
              )}
              <div className="list-item">
                <div className="grow"><b className="small">Meta de passos</b><div className="muted tiny">Aviso se ainda não bateu a meta</div></div>
                <input className="input sm" type="time" style={{ width: 110 }} value={n.stepsTime} onChange={(e) => setN({ stepsTime: e.target.value })} />
              </div>
              <button className="btn outline sm block" style={{ marginTop: 8 }} onClick={() => notify('Teste GymCats 🐾', 'As notificações estão funcionando!')}>
                Enviar notificação de teste
              </button>
              <p className="muted tiny" style={{ marginTop: 8 }}>
                {isNative()
                  ? 'Notificações nativas do Android: disparam mesmo com o app fechado.'
                  : 'Lembretes funcionam enquanto o GymCats estiver aberto ou em segundo plano.'}
              </p>
            </>
          )}
        </Sheet>
      )}

      {sheet === 'health' && (
        <Sheet title={isNativeHealth() ? 'Health Connect' : 'Google Health'} onClose={() => setSheet(null)}>
          <p className="muted small" style={{ marginBottom: 12 }}>
            {isNativeHealth()
              ? 'Sincroniza passos diários e atividades diretamente pelo Conexão Saúde (Health Connect) do seu Android.'
              : 'Importa seus passos diários e envia os treinos concluídos para sua conta Google.'}
          </p>
          {!isNativeHealth() && (
            <label className="field">
              <span>OAuth Client ID (Google Cloud)</span>
              <input className="input sm" value={clientId} placeholder="xxxx.apps.googleusercontent.com" onChange={(e) => setClientId(e.target.value)} />
            </label>
          )}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={!isNativeHealth() && !clientId.trim()} onClick={connectGoogle}>
              <IRefresh width="14" height="14" /> {g.connected ? 'Sincronizar' : 'Conectar'}
            </button>
            {isNativeHealth() && (
              <button className="btn outline sm" onClick={() => openHealthSettings().catch(() => toast('Health Connect não encontrado'))}>Permissões</button>
            )}
            {g.connected && !isNativeHealth() && (
              <button className="btn outline sm" onClick={() => { disconnect(); update((d) => { d.settings.google.connected = false; }); }}>Desconectar</button>
            )}
          </div>
          {g.connected && (
            <div className="list-item" style={{ marginTop: 10 }}>
              <div className="grow"><b className="small">Enviar treinos concluídos</b><div className="muted tiny">{isNativeHealth() ? 'Registra gasto calórico no Health Connect' : 'Registra como sessão de musculação'}</div></div>
              <Toggle checked={g.pushWorkouts} onChange={(v) => update((d) => { d.settings.google.pushWorkouts = v; })} />
            </div>
          )}
          {g.lastSync && <p className="muted tiny" style={{ marginTop: 8 }}>Última sincronização: {new Date(g.lastSync).toLocaleString('pt-BR')}</p>}
        </Sheet>
      )}

      {sheet === 'groq' && (
        <Sheet title="Nutrição por foto (Groq IA)" onClose={() => setSheet(null)}>
          <p className="muted small" style={{ marginBottom: 12 }}>
            Use sua chave gratuita da Groq para estimar alimentos, calorias e macros a partir de fotos das refeições.
          </p>
          <label className="field">
            <span>Chave individual da API Groq</span>
            <div className="row">
              <input className="input sm" type="password" value={groqKey} placeholder="gsk_..." onChange={(e) => setGroqKey(e.target.value)} />
              <button className="btn sm" onClick={() => {
                update((d) => { d.settings.groqApiKey = groqKey.trim(); });
                toast(groqKey.trim() ? 'Chave Groq salva!' : 'Chave Groq removida');
              }}>Salvar</button>
            </div>
          </label>
          <p className="muted tiny">
            Crie sua chave gratuita em <b>console.groq.com/keys</b>. Ela fica salva apenas neste aparelho.
          </p>
        </Sheet>
      )}

      {sheet === 'backup' && (
        <Sheet title="Backup dos dados" onClose={() => setSheet(null)}>
          <p className="muted small" style={{ marginBottom: 14 }}>
            Tudo fica salvo localmente neste aparelho (sem servidor). Exporte o backup para trocar de celular ou restaurar quando precisar.
          </p>
          <div className="stack">
            <button className="btn block" onClick={doExport}>Exportar backup (.json)</button>
            <button className="btn ghost block" onClick={() => fileRef.current.click()}>Restaurar backup (.json)</button>
          </div>
        </Sheet>
      )}

      {goals && <GoalsSheet onClose={() => setGoals(false)} />}
      {showStreak && <StreakShareModal streak={streak} onClose={() => setShowStreak(false)} />}
      {gallerySheet && (
        <GalleryPermissionSheet
          current={galleryPerm}
          onChoose={handleGalleryPermission}
          onClose={() => setGallerySheet(false)}
        />
      )}
    </>
  );
}

function SettingsRow({ icon, title, sub, onClick }) {
  return (
    <button type="button" className="settings-row" onClick={onClick}>
      <span className="settings-row-ico">{icon}</span>
      <div className="grow" style={{ textAlign: 'left' }}>
        <div className="small" style={{ fontWeight: 700 }}>{title}</div>
        {sub && <div className="muted tiny ellipsis">{sub}</div>}
      </div>
      <IChevR width="16" height="16" className="muted" />
    </button>
  );
}
