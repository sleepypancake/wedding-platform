import { Illustration } from './illustration';

// Украшение по краю на компьютере (ADR-06): акварельная гортензия, только для красоты
export function Decor() {
  return (
    <div aria-hidden="true">
      <Illustration name="hydrangea" className="decor decor-a" />
    </div>
  );
}
