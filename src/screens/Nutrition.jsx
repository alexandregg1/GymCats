import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, MEALS, mealsOn, nutritionTotals, latestWeightKg } from '../lib/store.jsx';
import { todayKey, toKey, fromKey, addDays, weekOf, WEEKDAYS_LETTER, fmtLong, uid } from '../lib/date.js';
import { searchFoods, searchOpenFoodFacts, scaleFood } from '../lib/foods.js';
import { analyzeMealPhoto } from '../lib/foodVision.js';
import { Sheet, toast, fmtNum } from '../components/UI.jsx';
import {
  IChevL, IChevR, IPlus, ITrash, ISettings, ICamera, IX,
  ICoffee, IUtensils, IMoon, IApple, ISearch, IBarcode, IMoreV, IMoreH, IPlusCircle,
} from '../components/Icons.jsx';
import { WaterCard } from './Home.jsx';

const MEAL_ICONS = {
  breakfast: ICoffee,
  lunch: IUtensils,
  dinner: IMoon,
  snacks: IApple,
};

/** Arco radial segmentado no mesmo estilo da tela de Passos (roxo GymCats) */
function NutritionRadialArc({ consumed = 0, goal = 2000 }) {
  const tickCount = 34;
  const startDeg = 152;
  const sweepDeg = 236;
  const ratio = Math.max(0, Math.min(1, consumed / Math.max(1, goal)));
  const filledCount = Math.round(ratio * tickCount);
  const over = consumed > goal;
  const accent = over ? 'var(--danger)' : 'var(--primary)';

  const cx = 100;
  const cy = 98;
  const rOuter = 86;
  const rInner = 72;

  const ticks = useMemo(
    () =>
      Array.from({ length: tickCount }, (_, i) => {
        const deg = startDeg + (i / (tickCount - 1)) * sweepDeg;
        const rad = (deg * Math.PI) / 180;
        return {
          x1: cx + Math.cos(rad) * rInner,
          y1: cy + Math.sin(rad) * rInner,
          x2: cx + Math.cos(rad) * rOuter,
          y2: cy + Math.sin(rad) * rOuter,
        };
      }),
    []
  );

  return (
    <div className="nutri-arc">
      <svg viewBox="0 0 200 144" className="nutri-arc-svg" aria-hidden="true">
        {ticks.map((t, i) => {
          const on = i < filledCount;
          return (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={on ? accent : 'var(--steps-track)'}
              strokeWidth={on ? 4.4 : 3.8}
              strokeLinecap="round"
              style={on ? { filter: `drop-shadow(0 0 4px ${accent})` } : undefined}
            />
          );
        })}
      </svg>
      <div className="nutri-arc-center">
        <b className="nutri-arc-num">{fmtNum(consumed)}</b>
        <span className="nutri-arc-lbl">kcal consumidas</span>
      </div>
    </div>
  );
}

export default function Nutrition() {
  const { data, update, user } = useStore();
  const today = todayKey();
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState(null); // chave da refeição (abre tela full-screen)
  const [photoMeal, setPhotoMeal] = useState(null);
  const [goals, setGoals] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [menuMeal, setMenuMeal] = useState(null);
  const [expandedMeal, setExpandedMeal] = useState(null);

  const meals = mealsOn(data, day);
  const totals = nutritionTotals(meals);
  const goal = data.settings.calorieGoal || 2000;
  const left = goal - totals.kcal;

  const week = useMemo(() => weekOf(fromKey(day)), [day]);
  const shiftWeek = (weeks) => {
    const next = toKey(addDays(fromKey(day), weeks * 7));
    setDay(next > today ? today : next);
  };
  const canNextWeek = toKey(week[6]) < today;

  const remove = (meal, id) => update((d) => {
    if (!d.meals[day]?.[meal]) return;
    d.meals[day][meal] = d.meals[day][meal].filter((f) => f.id !== id);
  });

  const clearMeal = (meal) => {
    update((d) => {
      if (d.meals[day]) d.meals[day][meal] = [];
    });
    setMenuMeal(null);
    toast('Refeição limpa');
  };

  // Macros alvo derivadas da meta de calorias (45% C / 30% P / 25% G)
  const macroGoal = {
    carbs: (goal * 0.45) / 4,
    protein: (goal * 0.3) / 4,
    fat: (goal * 0.25) / 9,
  };

  const firstName = (user?.name || 'Atleta').split(' ')[0];

  return (
    <div className="nutri-screen">
      {/* Calendário semanal com navegação (< S 28 ... D 3 >) */}
      <div className="nutri-week-bar">
        <button
          type="button"
          className="nutri-week-arrow"
          onClick={() => shiftWeek(-1)}
          aria-label="Semana anterior"
        >
          <IChevL width="18" height="18" />
        </button>

        <div className="nutri-week-days">
          {week.map((d) => {
            const k = toKey(d);
            const active = k === day;
            const future = k > today;
            const dayMeals = mealsOn(data, k);
            const hasFood = Object.values(dayMeals).some((arr) => arr.length > 0);
            return (
              <button
                key={k}
                type="button"
                className={`nutri-day-btn ${active ? 'active' : ''} ${future ? 'future' : ''}`}
                disabled={future}
                onClick={() => setDay(k)}
              >
                <span className="nutri-day-wd">{WEEKDAYS_LETTER[d.getDay()]}</span>
                <span className="nutri-day-num">{d.getDate()}</span>
                {hasFood && !active && <span className="nutri-day-dot" />}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="nutri-week-arrow"
          onClick={() => shiftWeek(1)}
          disabled={!canNextWeek}
          aria-label="Próxima semana"
        >
          <IChevR width="18" height="18" />
        </button>
      </div>

      {/* Card principal: Arco segmentado roxo + Restantes/Meta + 3 Macros */}
      <section className="card nutri-hero-card">
        <div className="nutri-hero-top">
          <button type="button" className="nutri-details-link" onClick={() => setDetailsOpen(true)}>
            Ver detalhes
          </button>
          <button
            type="button"
            className="nutri-gear-btn"
            onClick={() => setGoals(true)}
            aria-label="Configurar metas nutricionais"
          >
            <ISettings width="20" height="20" />
          </button>
        </div>

        <div className="nutri-gauge-row">
          <div className="nutri-side-stat">
            <b style={{ color: left < 0 ? 'var(--danger)' : undefined }}>
              {fmtNum(Math.abs(left))}
            </b>
            <span>{left >= 0 ? 'Restantes' : 'Acima'}</span>
          </div>

          <NutritionRadialArc consumed={totals.kcal} goal={goal} />

          <div className="nutri-side-stat">
            <b>{fmtNum(goal)}</b>
            <span>Meta</span>
          </div>
        </div>

        <div className="nutri-macros-divider" />

        <div className="nutri-macros-grid">
          <MacroCol label="Carbos" val={totals.carbs} goal={macroGoal.carbs} />
          <MacroCol label="Proteína" val={totals.protein} goal={macroGoal.protein} />
          <MacroCol label="Gordura" val={totals.fat} goal={macroGoal.fat} />
        </div>
      </section>

      {/* Card unificado das 4 refeições */}
      <section className="card nutri-meals-card">
        {MEALS.map((m, idx) => {
          const items = meals[m.key];
          const kcal = items.reduce((t, f) => t + (+f.kcal || 0), 0);
          const MealIcon = MEAL_ICONS[m.key] || IUtensils;
          const isOpen = expandedMeal === m.key || items.length > 0;
          return (
            <div key={m.key} className={`nutri-meal-block ${idx > 0 ? 'has-sep' : ''}`}>
              <div className="nutri-meal-row">
                <button
                  type="button"
                  className="nutri-meal-main"
                  onClick={() => setExpandedMeal((cur) => (cur === m.key ? null : m.key))}
                >
                  <span className="nutri-meal-ico">
                    <MealIcon width="20" height="20" />
                  </span>
                  <div className="nutri-meal-copy">
                    <b>{m.label}</b>
                    {items.length > 0 && (
                      <span>
                        {fmtNum(kcal)} kcal · {items.length} {items.length === 1 ? 'item' : 'itens'}
                      </span>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  className="nutri-meal-more"
                  onClick={() => setMenuMeal(m)}
                  aria-label={`Mais opções em ${m.label}`}
                >
                  <IMoreV width="18" height="18" />
                </button>

                <button
                  type="button"
                  className="nutri-meal-plus"
                  onClick={() => setAdding(m.key)}
                  aria-label={`Adicionar alimento em ${m.label}`}
                >
                  <IPlus width="20" height="20" />
                </button>
              </div>

              {isOpen && items.length > 0 && (
                <div className="nutri-meal-items">
                  {items.map((f) => (
                    <div className="nutri-food-row" key={f.id}>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="ellipsis small" style={{ fontWeight: 600 }}>{f.name}</div>
                        <div className="muted tiny">
                          {f.qty ? `${fmtNum(f.qty)} g · ` : ''}P {fmtNum(f.protein, 1)}g · C {fmtNum(f.carbs, 1)}g · G {fmtNum(f.fat, 1)}g
                        </div>
                      </div>
                      <b className="small" style={{ flex: 'none' }}>{fmtNum(f.kcal)} kcal</b>
                      <button
                        type="button"
                        className="icon-btn plain"
                        onClick={() => remove(m.key, f.id)}
                        aria-label="Remover"
                      >
                        <ITrash width="15" height="15" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Card da Mafalda (substituindo o mascote verde da referência na estética roxa GymCats) */}
      <section className="card nutri-mafalda-card">
        <div className="nutri-mafalda-top">
          <img
            src="./assets/avatars/cat-nutri.png"
            alt="Mafalda"
            className="nutri-mafalda-avatar"
          />
          <p className="nutri-mafalda-msg">
            {totals.kcal === 0
              ? `Oi, ${firstName}! Vamos registrar sua dieta de hoje e bater seus macros?`
              : left >= 0
                ? `Boa, ${firstName}! Ainda restam ${fmtNum(left)} kcal na sua meta de hoje.`
                : `Oi, ${firstName}! Você passou ${fmtNum(Math.abs(left))} kcal da meta de hoje.`}
          </p>
        </div>
        <button
          type="button"
          className="btn block nutri-mafalda-cta"
          onClick={() => setDetailsOpen(true)}
        >
          Ver detalhes e hidratação
        </button>
      </section>

      {/* Tela full-screen de adicionar alimento (2ª imagem) */}
      {adding && (
        <AddFoodScreen
          meal={adding}
          day={day}
          onClose={() => setAdding(null)}
          onPhoto={() => { const m = adding; setAdding(null); setPhotoMeal(m); }}
          onOpenGoals={() => { setAdding(null); setGoals(true); }}
        />
      )}

      {/* Menu ⋮ da refeição */}
      {menuMeal && (
        <Sheet title={menuMeal.label} onClose={() => setMenuMeal(null)}>
          <div className="stack">
            <button
              type="button"
              className="btn ghost block"
              onClick={() => { const k = menuMeal.key; setMenuMeal(null); setPhotoMeal(k); }}
            >
              <ICamera width="17" height="17" /> Registrar por foto (IA)
            </button>
            <button
              type="button"
              className="btn outline block"
              onClick={() => { const k = menuMeal.key; setMenuMeal(null); setAdding(k); }}
            >
              <IPlus width="17" height="17" /> Buscar alimento
            </button>
            {meals[menuMeal.key].length > 0 && (
              <button
                type="button"
                className="btn danger block"
                onClick={() => clearMeal(menuMeal.key)}
              >
                <ITrash width="16" height="16" /> Limpar {menuMeal.label.toLowerCase()}
              </button>
            )}
          </div>
        </Sheet>
      )}

      {/* Sheet de Detalhes + Hidratação */}
      {detailsOpen && (
        <Sheet title={`Detalhes · ${day === today ? 'Hoje' : fmtLong(day)}`} onClose={() => setDetailsOpen(false)}>
          <div className="nutri-detail-kpis">
            <div className="measure-cell center">
              <div className="muted tiny">Consumido</div>
              <div className="v">{fmtNum(totals.kcal)}</div>
              <div className="muted tiny">kcal</div>
            </div>
            <div className="measure-cell center">
              <div className="muted tiny">Proteína</div>
              <div className="v">{fmtNum(totals.protein)}g</div>
              <div className="muted tiny">de {fmtNum(macroGoal.protein)}g</div>
            </div>
            <div className="measure-cell center">
              <div className="muted tiny">Carbos</div>
              <div className="v">{fmtNum(totals.carbs)}g</div>
              <div className="muted tiny">de {fmtNum(macroGoal.carbs)}g</div>
            </div>
            <div className="measure-cell center">
              <div className="muted tiny">Gordura</div>
              <div className="v">{fmtNum(totals.fat)}g</div>
              <div className="muted tiny">de {fmtNum(macroGoal.fat)}g</div>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <WaterCard dateKey={day} embedded />
          </div>
        </Sheet>
      )}

      {photoMeal && <PhotoFoodSheet meal={photoMeal} day={day} onClose={() => setPhotoMeal(null)} />}
      {goals && <GoalsSheet onClose={() => setGoals(false)} />}
    </div>
  );
}

const MacroCol = ({ label, val, goal }) => {
  const pct = Math.min(100, (val / Math.max(1, goal)) * 100);
  return (
    <div className="nutri-macro-col">
      <span className="nutri-macro-lbl">{label}</span>
      <div className="nutri-macro-val">
        <b>{fmtNum(val)}</b>
        <small> g</small>
      </div>
      <div className="nutri-macro-bar">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

/* ---------- Tela Full-Screen de Adicionar Alimento (2ª imagem, sem voz, com Mafalda) ---------- */
function AddFoodScreen({ meal, day, onClose, onPhoto, onOpenGoals }) {
  const { data, update } = useStore();
  const [q, setQ] = useState('');
  const [activeTab, setActiveTab] = useState('history'); // 'history' | 'meals' | 'recipes'
  const [picked, setPicked] = useState(null);
  const [grams, setGrams] = useState('');
  const [custom, setCustom] = useState(null);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [barcodeVal, setBarcodeVal] = useState('');
  const [barcodeBusy, setBarcodeBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [plateOpen, setPlateOpen] = useState(false);

  const label = MEALS.find((m) => m.key === meal)?.label || 'Refeição';
  const currentMealItems = mealsOn(data, day)[meal] || [];

  // Histórico de alimentos já registrados
  const recents = useMemo(() => {
    const seen = new Map();
    const days = Object.keys(data.meals || {}).sort().reverse();
    for (const d of days) {
      for (const list of Object.values(data.meals[d] || {})) {
        for (const f of list || []) {
          if (f?.name && !seen.has(f.name)) seen.set(f.name, f);
        }
      }
    }
    return [...seen.values()].slice(0, 15);
  }, [data.meals]);

  // Refeições salvas / personalizadas
  const savedMeals = data.savedMeals || [];
  const customFoods = data.customFoods || [];

  const results = useMemo(() => searchFoods(q), [q]);
  const [offState, setOffState] = useState({ items: [], loading: false, error: false });

  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 3 || results.length > 0) {
      setOffState({ items: [], loading: false, error: false });
      return;
    }
    const ctrl = new AbortController();
    setOffState({ items: [], loading: true, error: false });
    const timer = setTimeout(() => {
      searchOpenFoodFacts(trimmed, { signal: ctrl.signal })
        .then((items) => setOffState({ items, loading: false, error: false }))
        .catch((err) => {
          if (err?.name === 'AbortError') return;
          setOffState({ items: [], loading: false, error: true });
        });
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, results.length]);

  const addItem = (item, closeAfter = false) => {
    update((d) => {
      d.meals[day] = d.meals[day] || {};
      d.meals[day][meal] = [...(d.meals[day][meal] || []), { ...item, id: uid() }];
    });
    toast(`${item.name} adicionado`);
    if (closeAfter) onClose();
  };

  const quickAddFood = (e, f) => {
    e.stopPropagation();
    const scaled = f.portion ? scaleFood(f, f.portion) : {
      name: f.name,
      qty: f.qty || 100,
      kcal: f.kcal || 0,
      protein: f.protein || 0,
      carbs: f.carbs || 0,
      fat: f.fat || 0,
    };
    addItem(scaled, false);
  };

  const saveCurrentAsMeal = () => {
    if (!currentMealItems.length) return toast('Adicione ao menos 1 alimento primeiro');
    const name = prompt('Nome para salvar este combo de refeição:', `${label} favorito`);
    if (!name?.trim()) return;
    update((d) => {
      d.savedMeals = d.savedMeals || [];
      d.savedMeals.unshift({
        id: uid(),
        name: name.trim(),
        items: currentMealItems.map(({ id, ...rest }) => rest),
      });
    });
    setMoreOpen(false);
    toast('Refeição salva em "Minhas refeições"!');
  };

  const applySavedMeal = (saved) => {
    update((d) => {
      d.meals[day] = d.meals[day] || {};
      const next = (saved.items || []).map((it) => ({ ...it, id: uid() }));
      d.meals[day][meal] = [...(d.meals[day][meal] || []), ...next];
    });
    toast(`"${saved.name}" adicionada!`);
  };

  const lookupBarcode = async () => {
    const code = barcodeVal.replace(/\D/g, '').trim();
    if (code.length < 6) return toast('Digite um código de barras válido');
    setBarcodeBusy(true);
    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`);
      const json = await res.json();
      const p = json?.product;
      if (!p) {
        toast('Produto não encontrado. Você pode criar manualmente.');
        setBarcodeBusy(false);
        return;
      }
      const n = p.nutriments || {};
      const kcal = Math.round(+n['energy-kcal_100g'] || (+n.energy_100g ? +n.energy_100g / 4.184 : 0) || 0);
      const item = {
        name: p.product_name_pt || p.product_name || `Produto ${code}`,
        kcal,
        protein: Math.round((+n.proteins_100g || 0) * 10) / 10,
        carbs: Math.round((+n.carbohydrates_100g || 0) * 10) / 10,
        fat: Math.round((+n.fat_100g || 0) * 10) / 10,
        portion: 100,
        portionLabel: '100 g',
        portions: [{ label: '100 g', grams: 100 }],
      };
      setBarcodeOpen(false);
      setBarcodeVal('');
      setPicked(item);
      setGrams('100');
    } catch {
      toast('Sem conexão para consultar o código de barras');
    }
    setBarcodeBusy(false);
  };

  const displayList = useMemo(() => {
    if (q.trim()) return results.length > 0 ? results : offState.items;
    if (activeTab === 'history') {
      const merged = [...recents];
      const names = new Set(merged.map((x) => x.name));
      for (const f of results) {
        if (!names.has(f.name)) {
          merged.push(f);
          names.add(f.name);
        }
      }
      return merged;
    }
    return [];
  }, [q, activeTab, recents, results, offState.items]);

  return (
    <div className="food-add-screen" role="dialog" aria-label={`Adicionar em ${label}`}>
      {/* Barra superior: X + campo Buscar alimento */}
      <header className="food-add-head">
        <button type="button" className="food-add-close" onClick={onClose} aria-label="Fechar">
          <IX width="22" height="22" />
        </button>
        <div className="food-search-box">
          <ISearch width="18" height="18" className="muted" />
          <input
            type="text"
            placeholder={`Buscar alimento (${label})`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
          {q && (
            <button type="button" className="food-search-clear" onClick={() => setQ('')} aria-label="Limpar busca">
              <IX width="15" height="15" />
            </button>
          )}
        </div>
      </header>

      {/* 3 Abas: Histórico | Minhas refeições | Minhas receitas */}
      <div className="food-add-tabs" role="tablist">
        {[
          ['history', 'Histórico'],
          ['meals', 'Minhas refeições'],
          ['recipes', 'Minhas receitas'],
        ].map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={activeTab === id ? 'active' : ''}
            onClick={() => setActiveTab(id)}
          >
            {text}
          </button>
        ))}
      </div>

      {/* 4 Ações rápidas: Código | Foto | Criar | Mais */}
      <div className="food-quick-grid">
        <button type="button" className="food-quick-btn" onClick={() => setBarcodeOpen(true)}>
          <IBarcode width="20" height="20" className="food-quick-ico" />
          <span>Código</span>
        </button>
        <button type="button" className="food-quick-btn" onClick={onPhoto}>
          <ICamera width="20" height="20" className="food-quick-ico" />
          <span>Foto</span>
        </button>
        <button
          type="button"
          className="food-quick-btn"
          onClick={() => setCustom({ name: q.trim(), kcal: '', qty: '100', protein: '', carbs: '', fat: '' })}
        >
          <IPlusCircle width="20" height="20" className="food-quick-ico" />
          <span>Criar</span>
        </button>
        <button type="button" className="food-quick-btn" onClick={() => setMoreOpen(true)}>
          <IMoreH width="20" height="20" />
          <span>Mais</span>
        </button>
      </div>

      {/* Lista rolável de alimentos / refeições / receitas */}
      <div className="food-add-scroll">
        {activeTab === 'meals' && !q.trim() ? (
          savedMeals.length > 0 ? (
            <div className="food-list-card">
              {savedMeals.map((sm) => {
                const totalKcal = (sm.items || []).reduce((s, it) => s + (+it.kcal || 0), 0);
                return (
                  <div className="food-pick-row" key={sm.id} onClick={() => applySavedMeal(sm)}>
                    <div className="food-pick-info">
                      <b>{sm.name}</b>
                      <span>{sm.items.length} itens · {fmtNum(totalKcal)} kcal</span>
                    </div>
                    <button
                      type="button"
                      className="food-pick-plus"
                      onClick={(e) => { e.stopPropagation(); applySavedMeal(sm); }}
                      aria-label={`Adicionar ${sm.name}`}
                    >
                      <IPlus width="18" height="18" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card empty small">
              Nenhuma refeição salva ainda. Adicione alimentos e toque em <b>Mais → Salvar refeição atual</b>.
            </div>
          )
        ) : activeTab === 'recipes' && !q.trim() ? (
          customFoods.length > 0 ? (
            <div className="food-list-card">
              {customFoods.map((cf) => (
                <div className="food-pick-row" key={cf.id || cf.name} onClick={() => addItem(cf, false)}>
                  <div className="food-pick-info">
                    <b>{cf.name}</b>
                    <span>{cf.qty ? `${fmtNum(cf.qty)} g · ` : ''}{fmtNum(cf.kcal)} kcal</span>
                  </div>
                  <button
                    type="button"
                    className="food-pick-plus"
                    onClick={(e) => { e.stopPropagation(); addItem(cf, false); }}
                    aria-label={`Adicionar ${cf.name}`}
                  >
                    <IPlus width="18" height="18" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="card empty small">
              Suas receitas e alimentos personalizados criados em <b>Criar</b> aparecem aqui.
            </div>
          )
        ) : (
          <>
            {displayList.length > 0 && (
              <div className="food-list-card">
                {displayList.map((f) => {
                  const subQty = f.portionLabel
                    ? `${f.portionLabel} (${f.portion} g)`
                    : f.qty
                      ? `${fmtNum(f.qty)} g`
                      : '100 g';
                  const subKcal = f.portion ? scaleFood(f, f.portion).kcal : f.kcal;
                  return (
                    <div
                      className="food-pick-row"
                      key={f.id || f.name}
                      onClick={() => {
                        if (f.portion) {
                          setPicked(f);
                          setGrams('');
                        } else {
                          addItem({
                            name: f.name,
                            qty: f.qty || 100,
                            kcal: f.kcal || 0,
                            protein: f.protein || 0,
                            carbs: f.carbs || 0,
                            fat: f.fat || 0,
                          }, false);
                        }
                      }}
                    >
                      <div className="food-pick-info">
                        <b>{f.name}</b>
                        <span>{subQty} · {fmtNum(subKcal)} kcal</span>
                      </div>
                      <button
                        type="button"
                        className="food-pick-plus"
                        onClick={(e) => quickAddFood(e, f)}
                        aria-label={`Adicionar ${f.name}`}
                      >
                        <IPlus width="18" height="18" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {q.trim() && !displayList.length && offState.loading && (
              <div className="empty small">Buscando “{q.trim()}” online…</div>
            )}
            {q.trim() && !displayList.length && !offState.loading && (
              <div className="empty small">
                {offState.error
                  ? 'Sem conexão para busca online. Toque em Criar para adicionar.'
                  : 'Nenhum alimento encontrado. Toque em Criar acima.'}
              </div>
            )}
          </>
        )}
      </div>

      {/* Mafalda no cantinho inferior direito (substituindo o halter verde) */}
      <img
        src="./assets/avatars/cat-nutri.png"
        alt="Mafalda"
        className="food-mafalda-float"
      />

      {/* Rodapé inferior: Prato com contador + Fechar (SEM botão de voz) */}
      <footer className="food-add-footer">
        <button
          type="button"
          className="food-plate-btn"
          onClick={() => setPlateOpen(true)}
          aria-label={`${currentMealItems.length} itens adicionados em ${label}`}
        >
          <span className="food-plate-circle">
            <b>{currentMealItems.length}</b>
          </span>
        </button>

        <button type="button" className="food-close-cta" onClick={onClose}>
          Fechar
        </button>
      </footer>

      {/* Sheet de porção/gramas ao tocar em um alimento */}
      {picked && (
        <Sheet title={picked.name} onClose={() => setPicked(null)}>
          {(() => {
            const g = grams === '' ? picked.portion : +grams;
            const s = scaleFood(picked, g || 0);
            const portions = picked.portions || [];
            return (
              <>
                <p className="muted small" style={{ marginBottom: 10 }}>
                  Porção sugerida: {picked.portionLabel} ({picked.portion} g)
                </p>
                {portions.length > 1 && (
                  <div className="chips" style={{ marginBottom: 12 }}>
                    {portions.map((p) => (
                      <button
                        key={`${p.label}-${p.grams}`}
                        type="button"
                        className={`chip ${g === p.grams ? 'active' : ''}`}
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() => setGrams(String(p.grams))}
                      >
                        {p.label === `${p.grams} g` ? p.label : `${p.label} (${p.grams} g)`}
                      </button>
                    ))}
                  </div>
                )}
                <label className="field">
                  <span>Quantidade (g ou ml)</span>
                  <input
                    className="input"
                    type="number"
                    inputMode="decimal"
                    value={grams}
                    placeholder={String(picked.portion)}
                    onChange={(e) => setGrams(e.target.value)}
                    autoFocus
                  />
                </label>
                <div className="grid2" style={{ gridTemplateColumns: 'repeat(4,1fr)', gap: 6, marginBottom: 14 }}>
                  {[['kcal', s.kcal], ['Prot.', s.protein], ['Carb.', s.carbs], ['Gord.', s.fat]].map(([l, v]) => (
                    <div className="measure-cell center" key={l}>
                      <div className="v">{fmtNum(v, 1)}</div>
                      <div className="muted tiny">{l}</div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn block"
                  onClick={() => {
                    addItem(s, false);
                    setPicked(null);
                  }}
                >
                  Adicionar em {label}
                </button>
              </>
            );
          })()}
        </Sheet>
      )}

      {/* Sheet de criar alimento personalizado / receita */}
      {custom && (
        <Sheet title="Criar alimento / receita" onClose={() => setCustom(null)}>
          <label className="field">
            <span>Nome</span>
            <input
              className="input"
              value={custom.name}
              onChange={(e) => setCustom({ ...custom, name: e.target.value })}
              autoFocus
            />
          </label>
          <div className="grid2" style={{ gap: 8 }}>
            <label className="field">
              <span>Calorias (kcal)</span>
              <input className="input" type="number" inputMode="decimal" value={custom.kcal} onChange={(e) => setCustom({ ...custom, kcal: e.target.value })} />
            </label>
            <label className="field">
              <span>Quantidade (g)</span>
              <input className="input" type="number" inputMode="decimal" value={custom.qty} onChange={(e) => setCustom({ ...custom, qty: e.target.value })} />
            </label>
            <label className="field">
              <span>Proteína (g)</span>
              <input className="input" type="number" inputMode="decimal" value={custom.protein} onChange={(e) => setCustom({ ...custom, protein: e.target.value })} />
            </label>
            <label className="field">
              <span>Carboidrato (g)</span>
              <input className="input" type="number" inputMode="decimal" value={custom.carbs} onChange={(e) => setCustom({ ...custom, carbs: e.target.value })} />
            </label>
            <label className="field">
              <span>Gordura (g)</span>
              <input className="input" type="number" inputMode="decimal" value={custom.fat} onChange={(e) => setCustom({ ...custom, fat: e.target.value })} />
            </label>
          </div>
          <button
            type="button"
            className="btn block"
            disabled={!custom.name.trim() || custom.kcal === ''}
            onClick={() => {
              const item = {
                name: custom.name.trim(),
                qty: +custom.qty || 100,
                kcal: +custom.kcal || 0,
                protein: +custom.protein || 0,
                carbs: +custom.carbs || 0,
                fat: +custom.fat || 0,
              };
              update((d) => {
                d.customFoods = d.customFoods || [];
                d.customFoods.unshift({ ...item, id: uid() });
              });
              addItem(item, false);
              setCustom(null);
            }}
          >
            Salvar e adicionar em {label}
          </button>
        </Sheet>
      )}

      {/* Sheet de código de barras */}
      {barcodeOpen && (
        <Sheet title="Buscar por código de barras" onClose={() => setBarcodeOpen(false)}>
          <p className="muted small" style={{ marginBottom: 10 }}>
            Digite o código EAN do rótulo do produto para buscar calorias e macros no OpenFoodFacts.
          </p>
          <label className="field">
            <span>Código de barras</span>
            <input
              className="input"
              type="text"
              inputMode="numeric"
              placeholder="Ex.: 7891000100103"
              value={barcodeVal}
              onChange={(e) => setBarcodeVal(e.target.value)}
              autoFocus
            />
          </label>
          <button type="button" className="btn block" disabled={barcodeBusy} onClick={lookupBarcode}>
            {barcodeBusy ? 'Buscando produto…' : 'Buscar produto'}
          </button>
        </Sheet>
      )}

      {/* Sheet "Mais" */}
      {moreOpen && (
        <Sheet title="Mais opções" onClose={() => setMoreOpen(false)}>
          <div className="stack">
            <button type="button" className="btn ghost block" onClick={saveCurrentAsMeal}>
              Salvar {label.toLowerCase()} atual em Minhas refeições
            </button>
            <button type="button" className="btn outline block" onClick={() => { setMoreOpen(false); onOpenGoals(); }}>
              <ISettings width="16" height="16" /> Configurar metas de calorias
            </button>
          </div>
        </Sheet>
      )}

      {/* Sheet do prato (itens já adicionados nesta refeição) */}
      {plateOpen && (
        <Sheet title={`${label} (${currentMealItems.length})`} onClose={() => setPlateOpen(false)}>
          {currentMealItems.length === 0 ? (
            <p className="muted small center">Nenhum item adicionado ainda em {label}.</p>
          ) : (
            currentMealItems.map((it) => (
              <div className="list-item" key={it.id}>
                <div className="grow">
                  <div className="small" style={{ fontWeight: 600 }}>{it.name}</div>
                  <div className="muted tiny">{it.qty ? `${fmtNum(it.qty)} g · ` : ''}{fmtNum(it.kcal)} kcal</div>
                </div>
                <button
                  type="button"
                  className="icon-btn plain"
                  onClick={() => update((d) => { d.meals[day][meal] = d.meals[day][meal].filter((x) => x.id !== it.id); })}
                  aria-label="Remover"
                >
                  <ITrash width="15" height="15" />
                </button>
              </div>
            ))
          )}
        </Sheet>
      )}
    </div>
  );
}

function PhotoFoodSheet({ meal, day, onClose }) {
  const { data, update } = useStore();
  const label = MEALS.find((m) => m.key === meal).label;
  const savedKey = data.settings.groqApiKey || '';
  const [apiKeyInput, setApiKeyInput] = useState(savedKey);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);
  const camRef = useRef();
  const galRef = useRef();

  const saveKey = () => {
    const k = apiKeyInput.trim();
    if (!k) return toast('Cole sua chave da API Groq');
    update((d) => { d.settings.groqApiKey = k; });
    toast('Chave Groq salva!');
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    setBusy(true);
    try {
      const res = await analyzeMealPhoto(file, savedKey);
      setResult(res);
      if (!res.items.length) setErr(res.note || 'Nenhum alimento identificado na foto.');
    } catch (ex) {
      setErr(ex.message || 'Falha ao analisar a foto');
    }
    setBusy(false);
  };

  const setItem = (i, k, val) => setResult((r) => ({
    ...r,
    items: r.items.map((it, idx) => (idx === i ? { ...it, [k]: val } : it)),
  }));

  const removeItem = (i) => setResult((r) => ({ ...r, items: r.items.filter((_, idx) => idx !== i) }));

  const confirmAdd = () => {
    const valid = (result?.items || [])
      .filter((it) => String(it.name || '').trim())
      .map((it) => ({
        id: uid(),
        name: String(it.name).trim(),
        qty: +it.qty || null,
        kcal: Math.max(0, Math.round(+it.kcal || 0)),
        protein: Math.max(0, +it.protein || 0),
        carbs: Math.max(0, +it.carbs || 0),
        fat: Math.max(0, +it.fat || 0),
      }));
    if (!valid.length) return toast('Adicione ao menos um alimento');
    update((d) => {
      d.meals[day] = d.meals[day] || {};
      d.meals[day][meal] = [...(d.meals[day][meal] || []), ...valid];
    });
    toast(`${valid.length} alimento(s) adicionado(s) em ${label} 📷`);
    onClose();
  };

  const totalKcal = (result?.items || []).reduce((s, it) => s + (+it.kcal || 0), 0);

  if (!savedKey) {
    return (
      <Sheet title={`Foto · ${label}`} onClose={onClose}>
        <p className="small muted" style={{ marginBottom: 12 }}>
          Para estimar alimentos, calorias e macros pela foto, cole sua chave gratuita da <b>Groq</b> (cada usuário usa sua própria chave):
        </p>
        <label className="field">
          <span>Chave da API Groq</span>
          <input className="input" type="password" value={apiKeyInput} onChange={(e) => setApiKeyInput(e.target.value)} placeholder="gsk_..." autoFocus />
        </label>
        <button className="btn block" onClick={saveKey}>Salvar chave e continuar</button>
        <details style={{ marginTop: 12 }}>
          <summary className="small link">Como pegar minha chave gratuita?</summary>
          <ol className="small muted" style={{ paddingLeft: 18, marginBottom: 0 }}>
            <li>Acesse <b>console.groq.com/keys</b> (pode entrar com sua conta Google).</li>
            <li>Toque em <b>Create API Key</b> e dê qualquer nome (ex.: GymCats).</li>
            <li>Copie a chave que começa com <code>gsk_...</code> e cole acima.</li>
          </ol>
        </details>
      </Sheet>
    );
  }

  return (
    <Sheet title={`Foto · ${label}`} onClose={onClose}>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={handleFile} />
      <input ref={galRef} type="file" accept="image/*" hidden onChange={handleFile} />

      {!result && (
        <div className="center" style={{ padding: '12px 0 6px' }}>
          <div className="photo-prompt-ico"><ICamera width="26" height="26" /></div>
          <p className="small muted" style={{ marginBottom: 16 }}>
            {busy ? 'Analisando sua refeição…' : 'Tire uma foto do prato ou escolha da galeria para estimar calorias e macros.'}
          </p>
          <div className="grid2" style={{ gap: 8 }}>
            <button className="btn" disabled={busy} onClick={() => camRef.current.click()}><ICamera width="17" height="17" /> Tirar foto</button>
            <button className="btn ghost" disabled={busy} onClick={() => galRef.current.click()}>Galeria</button>
          </div>
        </div>
      )}

      {err && <p className="small" style={{ color: 'var(--danger)', marginTop: 10 }}>{err}</p>}

      {result && (
        <>
          {result.previewUrl && (
            <img src={result.previewUrl} alt="Refeição" style={{ width: '100%', maxHeight: 190, objectFit: 'cover', borderRadius: 14, marginBottom: 10 }} />
          )}
          {result.note && <p className="tiny muted" style={{ marginBottom: 10 }}>{result.note}</p>}

          {result.items.map((it, i) => (
            <div className="ex-edit" key={i}>
              <div className="row" style={{ gap: 6, marginBottom: 6 }}>
                <input className="input sm" value={it.name} style={{ flex: 1 }} onChange={(e) => setItem(i, 'name', e.target.value)} />
                <button className="icon-btn plain" onClick={() => removeItem(i)} aria-label="Remover"><ITrash /></button>
              </div>
              <div className="grid2" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
                {[['qty', 'g'], ['kcal', 'kcal'], ['protein', 'P'], ['carbs', 'C'], ['fat', 'G']].map(([k, lbl]) => (
                  <label key={k}>
                    <span className="tiny muted" style={{ display: 'block', marginBottom: 2 }}>{lbl}</span>
                    <input className="input sm" type="number" inputMode="decimal" value={it[k]} style={{ padding: '6px 5px', fontSize: 13 }} onChange={(e) => setItem(i, k, e.target.value)} />
                  </label>
                ))}
              </div>
            </div>
          ))}

          {result.items.length > 0 && (
            <div className="row between small" style={{ margin: '10px 0 12px', fontWeight: 700 }}>
              <span>Total estimado</span>
              <span style={{ color: 'var(--primary)' }}>{fmtNum(totalKcal)} kcal</span>
            </div>
          )}

          <div className="stack">
            {result.items.length > 0 && (
              <button className="btn block" onClick={confirmAdd}>Adicionar {result.items.length} item(ns) em {label}</button>
            )}
            <button className="btn outline block" disabled={busy} onClick={() => { setResult(null); setErr(''); }}>Tirar outra foto</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

export function GoalsSheet({ onClose }) {
  const { data, update } = useStore();
  const [v, setV] = useState({ ...data.settings, weightGoal: data.settings.weightGoal ?? '' });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const save = () => {
    const wg = v.weightGoal === '' || v.weightGoal == null ? null : Math.max(20, Math.min(350, +v.weightGoal || 0));
    update((d) => {
      d.settings.calorieGoal = Math.max(500, +v.calorieGoal || 2000);
      d.settings.waterGoal = Math.max(250, +v.waterGoal || 2500);
      d.settings.stepGoal = Math.max(500, +v.stepGoal || 8000);
      d.settings.cupSize = Math.max(50, +v.cupSize || 250);
      if (wg !== d.settings.weightGoal) {
        d.settings.weightGoal = wg;
        d.settings.weightGoalStart = wg != null ? latestWeightKg(d) : null;
      }
    });
    toast('Metas atualizadas');
    onClose();
  };
  return (
    <Sheet title="Metas diárias" onClose={onClose}>
      <label className="field"><span>Meta de calorias (kcal)</span><input className="input" type="number" value={v.calorieGoal} onChange={set('calorieGoal')} /></label>
      <label className="field"><span>Meta de água (ml)</span><input className="input" type="number" step="250" value={v.waterGoal} onChange={set('waterGoal')} /></label>
      <label className="field"><span>Tamanho do copo (ml)</span><input className="input" type="number" step="50" value={v.cupSize} onChange={set('cupSize')} /></label>
      <label className="field"><span>Meta de passos</span><input className="input" type="number" step="500" value={v.stepGoal} onChange={set('stepGoal')} /></label>
      <label className="field">
        <span>Meta de peso (kg · opcional, maior ou menor que o atual)</span>
        <input className="input" type="number" inputMode="decimal" step="0.1" placeholder="Ex.: 65 ou 82" value={v.weightGoal} onChange={set('weightGoal')} />
      </label>
      <button className="btn block" onClick={save}>Salvar metas</button>
    </Sheet>
  );
}
