/** Drawing options and the customizable color palette. */

export const COLOR_GROUPS = {
  Curves: {
    demand: 'Demand / MPB',
    supply: 'Supply / MPC',
    taxed: 'Tax / subsidy curve',
    mr: 'Marginal revenue',
    mc: 'Marginal cost',
    atc: 'ATC',
    avc: 'AVC',
    afc: 'AFC',
    price: 'Price line (P = MR)',
    lratc: 'LRATC',
    sratc: 'SRATC',
    lrmc: 'LRMC',
    msb: 'MSB',
    msc: 'MSC',
    tc: 'Total cost',
    vc: 'Variable cost',
    fc: 'Fixed cost',
    tr: 'Total revenue',
  },
  Areas: {
    cs: 'Consumer surplus',
    ps: 'Producer surplus',
    dwl: 'Deadweight loss',
    revenue: 'Tax revenue',
    govcost: 'Subsidy cost',
    buyer: 'Buyer incidence',
    seller: 'Seller incidence',
    profit: 'Profit',
    loss: 'Loss',
    external: 'External cost/benefit',
    cheat: 'Incentive to cheat',
    trbox: 'Total revenue box',
  },
  General: {
    point: 'Points & guides',
    axis: 'Axes & text',
    grid: 'Grid',
    background: 'Background',
  },
} as const;

type Groups = typeof COLOR_GROUPS;
export type ColorKey = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups];

export const DEFAULT_COLORS: Record<ColorKey, string> = {
  demand: '#1f6feb',
  supply: '#e8590c',
  taxed: '#c92a2a',
  mr: '#0c8599',
  mc: '#d6336c',
  atc: '#7048e8',
  avc: '#2f9e44',
  afc: '#868e96',
  price: '#343a40',
  lratc: '#5f3dc4',
  sratc: '#9775fa',
  lrmc: '#e64980',
  msb: '#1864ab',
  msc: '#c2255c',
  tc: '#7048e8',
  vc: '#2f9e44',
  fc: '#868e96',
  tr: '#1f6feb',
  cs: '#4dabf7',
  ps: '#ffa94d',
  dwl: '#fcc419',
  revenue: '#69db7c',
  govcost: '#da77f2',
  buyer: '#748ffc',
  seller: '#ff8787',
  profit: '#40c057',
  loss: '#fa5252',
  external: '#e599f7',
  cheat: '#f783ac',
  trbox: '#a5d8ff',
  point: '#212529',
  axis: '#212529',
  grid: '#e9ecef',
  background: '#ffffff',
};

export type AreaLabelMode = 'name' | 'value' | 'none';

export interface StyleSettings {
  colors: Record<ColorKey, string>;
  lineWidth: number;
  fontSize: number;
  areaOpacity: number;
  showGrid: boolean;
  showTickLabels: boolean;
  showGuides: boolean;
  showPointLabels: boolean;
  showCurveLabels: boolean;
  showTitle: boolean;
  showLegend: boolean;
  areaLabels: AreaLabelMode;
  fontFamily: string;
}

export const DEFAULT_STYLE: StyleSettings = {
  colors: DEFAULT_COLORS,
  lineWidth: 2.5,
  fontSize: 14,
  areaOpacity: 0.4,
  showGrid: true,
  showTickLabels: true,
  showGuides: true,
  showPointLabels: true,
  showCurveLabels: true,
  showTitle: true,
  showLegend: true,
  areaLabels: 'name',
  fontFamily: 'Helvetica, Arial, sans-serif',
};
