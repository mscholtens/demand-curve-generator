/** Drawing options & custom coloring (slide-in panel on the right). */
import type { Dispatch } from 'react';
import type { Action } from '../state/reducer';
import { COLOR_GROUPS, type AreaLabelMode, type ColorKey, type StyleSettings } from '../state/style';
import { Param, Toggle, Segmented } from './controls';

export function StylePanel({ style, dispatch, onClose }: { style: StyleSettings; dispatch: Dispatch<Action>; onClose: () => void }) {
  const set = (patch: Partial<StyleSettings>) => dispatch({ type: 'setStyle', fn: (s) => ({ ...s, ...patch }) });
  const setColor = (k: ColorKey, v: string) => dispatch({ type: 'setStyle', fn: (s) => ({ ...s, colors: { ...s.colors, [k]: v } }) });

  return (
    <aside className="style-panel" aria-label="Drawing options">
      <div className="style-head">
        <h2>Drawing options</h2>
        <button className="btn icon" onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      <section>
        <h3>Lines & text</h3>
        <Param label="Line width" value={style.lineWidth} min={1} max={6} step={0.25} onChange={(lineWidth) => set({ lineWidth })} />
        <Param label="Font size" value={style.fontSize} min={10} max={22} step={1} onChange={(fontSize) => set({ fontSize })} />
        <Param label="Area opacity" value={style.areaOpacity} min={0.1} max={1} step={0.05} onChange={(areaOpacity) => set({ areaOpacity })} />
        <label className="param">
          <span className="param-label">Font</span>
          <select value={style.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
            <option value="Helvetica, Arial, sans-serif">Sans-serif</option>
            <option value="Georgia, 'Times New Roman', serif">Serif</option>
            <option value="'Courier New', monospace">Monospace</option>
          </select>
        </label>
      </section>

      <section>
        <h3>Show</h3>
        <Toggle label="Title" checked={style.showTitle} onChange={(showTitle) => set({ showTitle })} />
        <Toggle label="Grid" checked={style.showGrid} onChange={(showGrid) => set({ showGrid })} />
        <Toggle label="Axis numbers and tick marks (off: illustrative graph)" checked={style.showTickLabels} onChange={(showTickLabels) => set({ showTickLabels })} />
        <Toggle label="Guide lines & axis tags" checked={style.showGuides} onChange={(showGuides) => set({ showGuides })} />
        <Toggle label="Point labels" checked={style.showPointLabels} onChange={(showPointLabels) => set({ showPointLabels })} />
        <Toggle label="Curve labels" checked={style.showCurveLabels} onChange={(showCurveLabels) => set({ showCurveLabels })} />
        <Toggle label="Legend with show/hide toggles (not exported)" checked={style.showLegend} onChange={(showLegend) => set({ showLegend })} />
        <div className="param">
          <span className="param-label">Area labels</span>
          <Segmented<AreaLabelMode>
            small
            value={style.areaLabels}
            onChange={(areaLabels) => set({ areaLabels })}
            options={[
              { value: 'name', label: 'Name' },
              { value: 'value', label: 'Name = value' },
              { value: 'none', label: 'None' },
            ]}
          />
        </div>
      </section>

      {Object.entries(COLOR_GROUPS).map(([group, keys]) => (
        <section key={group}>
          <h3>{group} colors</h3>
          <div className="color-grid">
            {Object.entries(keys).map(([k, label]) => (
              <label key={k} className="color-item">
                <input type="color" value={style.colors[k as ColorKey]} onChange={(e) => setColor(k as ColorKey, e.target.value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>
      ))}

      <section className="row">
        <button
          className="btn small"
          onClick={() => {
            const gray = Object.fromEntries(Object.keys(style.colors).map((k) => [k, k === 'background' ? '#ffffff' : k === 'grid' ? '#eeeeee' : '#222222'])) as Record<ColorKey, string>;
            set({ colors: gray, areaOpacity: 0.25 });
          }}
        >
          Black & white preset
        </button>
        <button className="btn small" onClick={() => dispatch({ type: 'resetStyle' })}>
          Reset to defaults
        </button>
      </section>
    </aside>
  );
}
