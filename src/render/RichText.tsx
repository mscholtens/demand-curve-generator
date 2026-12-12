/**
 * Labels with simple subscripts: "P_b", "D_1", "Q_{tax}". Used both in SVG (tspan) and in HTML (sub).
 */
import { Fragment } from 'react';

const TOKEN = /(_\{[^}]*\}|_[A-Za-z0-9*′]+)/;

function split(text: string): { s: string; sub: boolean }[] {
  return text
    .split(TOKEN)
    .filter((p) => p.length > 0)
    .map((p) => (p.startsWith('_') ? { s: p.replace(/^_\{?/, '').replace(/\}$/, ''), sub: true } : { s: p, sub: false }));
}

/** Plain string without markup (for file names, aria labels). */
export const plain = (text: string) => split(text).map((p) => p.s).join('');

/** Children for an SVG <text>, using dy shifts (works in every browser and in PNG export). */
export function SvgRich({ text }: { text: string }) {
  const parts = split(text);
  let shifted = false;
  return (
    <>
      {parts.map((p, i) => {
        if (p.sub && !shifted) {
          shifted = true;
          return (
            <tspan key={i} dy="0.32em" fontSize="75%">
              {p.s}
            </tspan>
          );
        }
        if (!p.sub && shifted) {
          shifted = false;
          return (
            <tspan key={i} dy="-0.32em">
              {p.s}
            </tspan>
          );
        }
        return (
          <tspan key={i} fontSize={p.sub ? '75%' : undefined}>
            {p.s}
          </tspan>
        );
      })}
    </>
  );
}

export function HtmlRich({ text }: { text: string }) {
  return (
    <>
      {split(text).map((p, i) => (p.sub ? <sub key={i}>{p.s}</sub> : <Fragment key={i}>{p.s}</Fragment>))}
    </>
  );
}
