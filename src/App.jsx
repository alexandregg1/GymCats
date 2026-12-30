import { useEffect, useState } from 'react';
import { useStore } from './lib/store.jsx';
import { ToastHost, toast } from './components/UI.jsx';
import BottomNav from './components/BottomNav.jsx';
import TrainingSheet from './components/TrainingSheet.jsx';
import Login from './screens/Login.jsx';
import Home from './screens/Home.jsx';
import Evolution from './screens/Evolution.jsx';
import Nutrition from './screens/Nutrition.jsx';
import Cardio from './screens/Cardio.jsx';
import CardioPrepare from './screens/CardioPrepare.jsx';
import CardioGps from './screens/CardioGps.jsx';
import CardioIndoor from './screens/CardioIndoor.jsx';
import CardioSummary from './screens/CardioSummary.jsx';
import CardioShare from './screens/CardioShare.jsx';
import Steps from './screens/Steps.jsx';
import StepsConfig from './screens/StepsConfig.jsx';
import StepsShare from './screens/StepsShare.jsx';
import Water from './screens/Water.jsx';
import MyWorkouts from './screens/MyWorkouts.jsx';
import WorkoutEditor from './screens/WorkoutEditor.jsx';
import Session from './screens/Session.jsx';
import WorkoutShare from './screens/WorkoutShare.jsx';
import Settings from './screens/Settings.jsx';
import { useReminders } from './lib/notifications.js';
import { syncStepsWeekSilent, isNativeHealth } from './lib/googleHealth.js';
import {
  isNativeStepSensor,
  getStepSensorAvailability,
  hasStepSensorPermission,
  startStepSensor,
  stopStepSensor,
  addStepSensorListener,
} from './lib/stepSensor.js';
import { todayKey } from './lib/date.js';
import { parseRoute, recordRoute, installHardwareBack } from './lib/router.js';

export { navigate } from './lib/router.js';

export default function App() {
  const { user, data, update } = useStore();
  const [route, setRoute] = useState(parseRoute);
  const [sheet, setSheet] = useState(false);

  // Sincroniza passos do Health Connect (Samsung Health) ao abrir, voltar ao app e em tempo real (a cada 20s)
  useEffect(() => {
    if (!user || !data || !isNativeHealth()) return;
    let inFlight = false;
    let lastRun = 0;

    const emitState = (syncing) => {
      window.__gymcatsHealthSyncing = syncing;
      window.dispatchEvent(new CustomEvent('gymcats:health-sync-state', { detail: { syncing } }));
    };

    const syncNow = async (force = false) => {
      if (inFlight) return;
      if (!force && Date.now() - lastRun < 3_000) return;
      inFlight = true;
      lastRun = Date.now();
      emitState(true);
      try {
        const byDay = await syncStepsWeekSilent(7);
        if (byDay) {
          const today = todayKey();
          update((d) => {
            d.steps = d.steps || {};
            for (const [k, val] of Object.entries(byDay)) {
              if (typeof val !== 'number' || val < 0) continue;
              // Health Connect já deduplica Samsung Health + relógio + celular conforme prioridade do usuário
              if (k === today) {
                d.steps[k] = val > 0 ? val : (d.steps[k] || 0);
              } else {
                d.steps[k] = Math.max(d.steps[k] || 0, val);
              }
            }
            d.settings.google.connected = true;
            d.settings.google.lastSync = Date.now();
          });
        }
      } finally {
        inFlight = false;
        emitState(false);
      }
    };

    syncNow(true);
    const intervalId = setInterval(() => {
      if (!document.hidden) syncNow(false);
    }, 20_000);
    const onVisible = () => { if (!document.hidden) syncNow(true); };
    const onManual = () => syncNow(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('gymcats:health-sync', onManual);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('gymcats:health-sync', onManual);
      emitState(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Captura automática de passos pelo sensor de hardware do Android (TYPE_STEP_COUNTER)
  const stepSensorEnabled = !!data?.settings?.stepSensor?.enabled;
  useEffect(() => {
    if (!user || !data || !isNativeStepSensor() || !stepSensorEnabled) {
      if (isNativeStepSensor()) stopStepSensor();
      return;
    }
    let cancelled = false;
    let handle = null;

    const applySteps = (steps, date) => {
      if (typeof steps !== 'number' || steps <= 0) return;
      const k = date || todayKey();
      update((d) => {
        if (steps > (d.steps[k] || 0)) d.steps[k] = steps;
      });
    };

    const init = async () => {
      const avail = await getStepSensorAvailability();
      if (cancelled || !avail?.available) return;
      const granted = await hasStepSensorPermission();
      if (cancelled || !granted) return;

      handle = await addStepSensorListener((ev) => {
        if (!cancelled) applySteps(ev?.steps, ev?.date);
      });
      const res = await startStepSensor().catch(() => null);
      if (!cancelled && res) applySteps(res.steps, res.date);
    };

    init();
    const onVisible = () => { if (!document.hidden && !handle) init(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('gymcats:step-sensor-start', init);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('gymcats:step-sensor-start', init);
      handle?.remove?.();
      stopStepSensor();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, stepSensorEnabled]);

  useEffect(() => {
    const on = () => {
      recordRoute();
      setRoute(parseRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    const uninstallBack = installHardwareBack(() => toast('Toque em voltar novamente para sair'));
    return () => {
      window.removeEventListener('hashchange', on);
      uninstallBack();
    };
  }, []);

  useReminders();

  if (!user || !data) return (<><Login /><ToastHost /></>);

  let screen;
  switch (route.name) {
    case 'evolucao': screen = <Evolution />; break;
    case 'nutricao': screen = <Nutrition />; break;
    case 'cardio': screen = <Cardio />; break;
    case 'cardio-prepare': screen = <CardioPrepare initialType={route.params.type} />; break;
    case 'cardio-gps':
      screen = (
        <CardioGps
          activityId={route.params.activity}
          goal={route.params.goal}
          goalVal={route.params.goalVal}
          weight={route.params.weight}
        />
      );
      break;
    case 'cardio-indoor':
      screen = (
        <CardioIndoor
          activityId={route.params.activity}
          goal={route.params.goal}
          goalVal={route.params.goalVal}
          speed={route.params.speed}
          incline={route.params.incline}
          weight={route.params.weight}
        />
      );
      break;
    case 'cardio-summary': screen = <CardioSummary id={route.params.id} />; break;
    case 'cardio-share': screen = <CardioShare id={route.params.id} />; break;
    case 'passos': screen = <Steps />; break;
    case 'passos-config': screen = <StepsConfig />; break;
    case 'passos-share': screen = <StepsShare />; break;
    case 'agua': screen = <Water />; break;
    case 'treinos': screen = <MyWorkouts onCreate={() => setSheet(true)} />; break;
    case 'editor': screen = <WorkoutEditor id={route.params.id} mode={route.params.mode} />; break;
    case 'sessao': screen = <Session />; break;
    case 'compartilhar': screen = <WorkoutShare id={route.params.id} />; break;
    case 'config': screen = <Settings />; break;
    default: screen = <Home onPlus={() => setSheet(true)} />;
  }

  const hideNav =
    route.name === 'sessao' ||
    route.name === 'editor' ||
    route.name === 'compartilhar' ||
    route.name === 'cardio-prepare' ||
    route.name === 'cardio-gps' ||
    route.name === 'cardio-indoor' ||
    route.name === 'cardio-summary' ||
    route.name === 'cardio-share' ||
    route.name === 'passos-config' ||
    route.name === 'passos-share';

  return (
    <>
      <main className="app">{screen}</main>
      {!hideNav && <BottomNav current={route.name} onPlus={() => setSheet(true)} />}
      {sheet && <TrainingSheet onClose={() => setSheet(false)} />}
      <ToastHost />
    </>
  );
}
