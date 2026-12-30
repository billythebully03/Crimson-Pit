import { useEffect, useRef, useState } from "react";
import { startGame } from "../core/game";
import { HEAD_URL, SKIN_META, SKINS } from "../core/characters";
import { CLASS_INFO, FIGHTER_CLASS, type FighterClass } from "../core/classes";

/* Список имён разложен по классам: рукопашные и летуны. */
const ROSTER: { cls: FighterClass; skins: typeof SKINS }[] = (["melee", "flyer"] as FighterClass[])
  .map(cls => ({ cls, skins: SKINS.filter(skin => FIGHTER_CLASS[skin] === cls) }))
  .filter(group => group.skins.length > 0);

/* Единственный элемент интерфейса: «+» в левом верхнем углу. Ни меню,
   ни паузы, ни звука, ни выбора карты — только список имён. */
export default function App() {
  const api = useRef<ReturnType<typeof startGame> | null>(null);
  const spawn = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const game = startGame();
    api.current = game;
    return () => {
      game.destroy();
      if (api.current === game) api.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      const target = event.target as Node | null;
      if (target && spawn.current?.contains(target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <main id="game" aria-label="Dummy Pit — арена">
      <canvas id="gameCv" aria-label="Бойцы на арене" />
      <div className={`spawn${open ? " isOpen" : ""}`} ref={spawn}>
        <button
          className="spawnButton"
          type="button"
          aria-label={open ? "Закрыть список" : "Заспавнить персонажа"}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          +
        </button>
        {open && (
          <ul className="spawnList">
            {ROSTER.map(({ cls, skins }) => (
              <li key={cls} className="spawnGroup">
                <p className="spawnGroupTitle">
                  {CLASS_INFO[cls].label}
                  <span>{CLASS_INFO[cls].note}</span>
                </p>
                <ul>
                  {skins.map(skin => (
                    <li key={skin}>
                      <button
                        type="button"
                        onClick={() => {
                          api.current?.spawn(skin);
                          setOpen(false);
                        }}
                      >
                        <img src={HEAD_URL[skin]} alt="" draggable={false} />
                        <span>{SKIN_META[skin].label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
