/** Formula fields for linear demand and supply curves, shared by the modes. */
import type { Demand, Supply } from '../model/linear';
import { demandEquation, supplyEquation } from '../model/linear';
import { formulaError, parseDemand, parseSupply } from '../model/parse';
import { FormulaInput } from './controls';

export function DemandFormula({ D, onChange, name = 'Demand' }: { D: Demand; onChange: (D: Demand) => void; name?: string }) {
  return (
    <FormulaInput
      ariaLabel={`${name} formula`}
      value={demandEquation(D, 'price')}
      placeholder="P = 100 − 2Q or Qd = 50 − 0.5P"
      onCommit={(text) => {
        try {
          onChange(parseDemand(text));
          return null;
        } catch (e) {
          return formulaError(e);
        }
      }}
    />
  );
}

export function SupplyFormula({ S, onChange, name = 'Supply' }: { S: Supply; onChange: (S: Supply) => void; name?: string }) {
  return (
    <FormulaInput
      ariaLabel={`${name} formula`}
      value={supplyEquation(S, 'price')}
      placeholder="P = 10 + Q or Qs = −10 + P"
      onCommit={(text) => {
        try {
          onChange(parseSupply(text));
          return null;
        } catch (e) {
          return formulaError(e);
        }
      }}
    />
  );
}
