import { Illustration } from './illustration';

// Украшения по краям на компьютере (ADR-06): те же акварельные вырезки, только для красоты
export function Decor() {
  return (
    <div aria-hidden="true">
      <Illustration name="hydrangea" className="decor decor-a" />
      <Illustration name="bouquet" className="decor decor-b" />
      <Illustration name="lemons" className="decor decor-c" />
    </div>
  );
}
