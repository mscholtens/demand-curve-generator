import type { AnalysisSection } from '../render/types';
import { HtmlRich } from '../render/RichText';

/** Calculation results shown under each pane's graphs. Labels starting with two spaces are indented. */
export function AnalysisPanel({ sections }: { sections: AnalysisSection[] }) {
  return (
    <div className="analysis">
      {sections.map((sec) => (
        <div className="card" key={sec.title}>
          <h3>
            <HtmlRich text={sec.title} />
          </h3>
          <table>
            <tbody>
              {sec.rows.map((r, i) => (
                <tr key={i} className={r.label.startsWith('  ') ? 'sub' : undefined} title={r.hint}>
                  <th>
                    <HtmlRich text={r.label.trim()} />
                  </th>
                  <td className={r.emphasis ? 'em' : undefined}>
                    <HtmlRich text={r.value} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sec.notes?.map((n, i) => (
            <p className="note" key={i}>
              {n}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
