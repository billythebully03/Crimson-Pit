import { useEffect, useRef, useState } from "react";
import { startGame } from "./game/engine";
import { SKINS, SKIN_META } from "./Gameplay/HEROES/CHARACTERS/characters";
import type { SkinKey } from "./Gameplay/HEROES/CHARACTERS/characters";

// Единственный UI: «+» в левом верхнем углу раскрывает список имён. Выбранное имя
// ставится на карту щелчком по полу/пространству карты.
export default function App() {
  const api = useRef<ReturnType<typeof startGame> | null>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<SkinKey | null>(null);

  useEffect(() => {
    api.current = startGame();
    return () => {
      api.current?.destroy();
      api.current = null;
    };
  }, []);

  function pick(skin: SkinKey) {
    setPicked(skin);
    setOpen(false);
    api.current?.selectSkin(skin);
  }

  return (
    <section id="game" aria-label="Карта">
      <canvas id="gameCv" aria-label="Карта" />
      <div className="spawner">
        <button
          type="button"
          className="plus"
          aria-label="Выбрать персонажа"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
        >+</button>
        {open && (
          <ul className="names" role="listbox" aria-label="Имена">
            {SKINS.map(skin => (
              <li key={skin}>
                <button type="button" role="option" aria-selected={picked === skin} onClick={() => pick(skin)}>
                  {SKIN_META[skin].label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {picked && !open && <span className="picked">{SKIN_META[picked].label}</span>}
      </div>
    </section>
  );
}
